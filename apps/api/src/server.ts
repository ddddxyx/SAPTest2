import { readFile } from 'node:fs/promises';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import pg from 'pg';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { CreateRunSchema } from '@visual-test/shared';
import { loadConfig, LocalFileArtifactStore, modelStatus, PostgresRunRepository, RuntimeEventBus } from '@visual-test/core';
import { RunCoordinator } from './coordinator.js';

const config = loadConfig(); const logger = { level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.authorization', '*.password', '*.token', '*.apiKey'] };
const app = Fastify({ logger }); await app.register(cors, { origin: config.WEB_ORIGIN });
const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
try { await pool.query('SELECT 1'); } catch (error) { const reason = error instanceof Error ? error.message : String(error); throw new Error(`Cannot connect to local PostgreSQL. Start the PostgreSQL service and check DATABASE_URL in .env. ${reason}`); }
const repository = new PostgresRunRepository(pool); const events = new RuntimeEventBus(repository);
const checkpointer = PostgresSaver.fromConnString(config.DATABASE_URL); await checkpointer.setup(); await repository.markRecoverableRuns();
const coordinator = new RunCoordinator(config, repository, events, checkpointer); const artifactStore = new LocalFileArtifactStore(config.ARTIFACT_ROOT);

app.get('/api/health', async () => { await pool.query('SELECT 1'); return { ok: true, service: 'visual-test-api' }; });
app.get('/api/config/model-status', async () => ({ ...modelStatus(config), plannerModel: config.PLANNER_MODEL, midsceneModel: config.MIDSCENE_MODEL_NAME }));
app.post('/api/runs', async (request, reply) => { const input = CreateRunSchema.parse(request.body); const run = await coordinator.create(input.targetUrl, input.task); return reply.code(202).send({ runId: run.id, status: run.status }); });
app.get<{ Params: { id: string } }>('/api/runs/:id', async (request, reply) => { const run = await repository.get(request.params.id); return run ?? reply.code(404).send({ error: 'Run not found' }); });
app.get<{ Params: { id: string } }>('/api/runs/:id/checkpoints', async (request) => repository.listCheckpoints(request.params.id));
app.get<{ Params: { id: string } }>('/api/runs/:id/artifacts', async (request) => repository.listArtifacts(request.params.id));
app.get<{ Params: { id: string }; Querystring: { path: string } }>('/api/runs/:id/artifact', async (request, reply) => { const target = path.resolve(request.query.path); const expected = path.resolve(artifactStore.root, 'runs', request.params.id); if (!target.startsWith(`${expected}${path.sep}`)) return reply.code(400).send({ error: 'Invalid artifact path' }); const data = await readFile(target); return reply.type(target.endsWith('.png') ? 'image/png' : 'application/octet-stream').send(data); });
app.get<{ Params: { id: string } }>('/api/runs/:id/events', async (request, reply) => { reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': config.WEB_ORIGIN }); for (const event of await repository.listEvents(request.params.id)) reply.raw.write(`data: ${JSON.stringify(event)}\n\n`); const unsubscribe = events.subscribe(request.params.id, (event) => reply.raw.write(`data: ${JSON.stringify(event)}\n\n`)); const timer = setInterval(() => reply.raw.write(': keepalive\n\n'), 15_000); request.raw.on('close', () => { clearInterval(timer); unsubscribe(); }); return reply.hijack(); });
app.post<{ Params: { id: string; clarificationId: string }; Body: { answer: string } }>('/api/runs/:id/clarifications/:clarificationId', async (request, reply) => { const run = await repository.get(request.params.id); if (!run?.state?.clarification || run.state.clarification.id !== request.params.clarificationId) return reply.code(409).send({ error: 'Clarification is not pending' }); void coordinator.resume(run, { kind: 'clarification', answer: request.body.answer }); return reply.code(202).send({ status: 'RESUMING' }); });
app.post<{ Params: { id: string; approvalId: string }; Body: { approved: boolean } }>('/api/runs/:id/approvals/:approvalId', async (request, reply) => { const run = await repository.get(request.params.id); if (!run?.state?.approval || run.state.approval.id !== request.params.approvalId) return reply.code(409).send({ error: 'Approval is not pending' }); void coordinator.resume(run, { kind: 'approval', approved: request.body.approved }); return reply.code(202).send({ status: 'RESUMING' }); });
app.post<{ Params: { id: string } }>('/api/runs/:id/cancel', async (request, reply) => { await coordinator.cancel(request.params.id); return reply.code(202).send({ status: 'CANCELLED' }); });
app.setErrorHandler((error: unknown, _request, reply) => { app.log.error(error); const validation = typeof error === 'object' && error !== null && 'issues' in error; const message = error instanceof Error ? error.message : String(error); reply.code(validation ? 400 : 500).send({ error: message }); });
const shutdown = async () => { await app.close(); await checkpointer.end(); await pool.end(); }; process.on('SIGINT', () => void shutdown()); process.on('SIGTERM', () => void shutdown());
await app.listen({ host: config.API_HOST, port: config.API_PORT });
