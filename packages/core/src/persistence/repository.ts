import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { AgentState, RunPhase, RunRecord, RuntimeEvent, TaskSpec } from '@visual-test/shared';

export interface RunRepository {
  create(run: RunRecord): Promise<void>; get(id: string): Promise<RunRecord | undefined>; updateState(id: string, state: AgentState): Promise<void>;
  saveTaskSpec(runId: string, spec: TaskSpec, version: number, parentVersion: number | undefined, reason: string): Promise<void>;
  addEvent(event: RuntimeEvent): Promise<void>; listEvents(runId: string): Promise<RuntimeEvent[]>;
  saveCheckpoint(checkpoint: CheckpointRecord): Promise<void>; getCheckpoint(id: string): Promise<CheckpointRecord | undefined>;
  markCheckpointSuccessful(id: string): Promise<void>;
  listCheckpoints(runId: string): Promise<CheckpointRecord[]>; listArtifacts(runId: string): Promise<Array<{ id: string; kind: string; path: string }>>;
  addArtifact(runId: string, kind: string, artifactPath: string): Promise<void>;
  saveHumanRequest(runId: string, kind: 'clarification' | 'approval', id: string, request: unknown): Promise<void>;
  answerHumanRequest(runId: string, kind: 'clarification' | 'approval', id: string, answer: unknown): Promise<void>;
  markRecoverableRuns(): Promise<number>;
}
export interface CheckpointRecord { id: string; runId: string; kind: 'SOFT' | 'HARD'; successful: boolean; data: Record<string, unknown>; createdAt: string; }

export class PostgresRunRepository implements RunRepository {
  constructor(private readonly pool: pg.Pool) {}
  async create(run: RunRecord) { await this.pool.query('INSERT INTO runs(id,thread_id,original_request,target_url,status,current_phase,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)', [run.id, run.threadId, run.originalRequest, run.targetUrl, run.status, run.currentPhase, run.createdAt]); }
  async get(id: string): Promise<RunRecord | undefined> { const { rows } = await this.pool.query<DbRun>('SELECT * FROM runs WHERE id=$1', [id]); return rows[0] ? mapRun(rows[0]) : undefined; }
  async updateState(id: string, state: AgentState) { const terminal = ['COMPLETED', 'FAILED', 'CANCELLED'].includes(state.phase); await this.pool.query('UPDATE runs SET status=$2,current_phase=$2,current_step_id=$3,state=$4,started_at=COALESCE(started_at,now()),finished_at=CASE WHEN $5 THEN now() ELSE finished_at END,failure_reason=$6 WHERE id=$1', [id, state.phase, state.currentStepId ?? null, state, terminal, state.failure?.message ?? null]); }
  async saveTaskSpec(runId: string, spec: TaskSpec, version: number, parentVersion: number | undefined, reason: string) { const client = await this.pool.connect(); try { await client.query('BEGIN'); await client.query('INSERT INTO task_spec_versions(id,run_id,version,parent_version,change_reason,spec) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), runId, version, parentVersion ?? null, reason, spec]); for (const step of spec.steps) await client.query('INSERT INTO semantic_steps(id,run_id,task_spec_version,status,data) VALUES($1,$2,$3,$4,$5)', [step.id, runId, version, step.status, step]); await client.query('COMMIT'); } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); } }
  async addEvent(event: RuntimeEvent) { await this.pool.query('INSERT INTO runtime_events(id,run_id,type,phase,step_id,action_id,checkpoint_id,payload,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [event.id, event.runId, event.type, event.phase, event.stepId ?? null, event.actionId ?? null, event.checkpointId ?? null, event.payload, event.createdAt]); }
  async listEvents(runId: string) { const { rows } = await this.pool.query<DbEvent>('SELECT * FROM runtime_events WHERE run_id=$1 ORDER BY created_at,id', [runId]); return rows.map(mapEvent); }
  async saveCheckpoint(c: CheckpointRecord) { await this.pool.query('INSERT INTO checkpoints(id,run_id,kind,successful,data,created_at) VALUES($1,$2,$3,$4,$5,$6)', [c.id, c.runId, c.kind, c.successful, c.data, c.createdAt]); }
  async getCheckpoint(id: string) { const { rows } = await this.pool.query<DbCheckpoint>('SELECT * FROM checkpoints WHERE id=$1', [id]); return rows[0] ? mapCheckpoint(rows[0]) : undefined; }
  async markCheckpointSuccessful(id: string) { await this.pool.query('UPDATE checkpoints SET successful=true WHERE id=$1', [id]); }
  async listCheckpoints(runId: string) { const { rows } = await this.pool.query<DbCheckpoint>('SELECT * FROM checkpoints WHERE run_id=$1 ORDER BY created_at DESC', [runId]); return rows.map(mapCheckpoint); }
  async listArtifacts(runId: string) { const { rows } = await this.pool.query<{ id: string; kind: string; path: string }>('SELECT id,kind,path FROM artifacts WHERE run_id=$1 ORDER BY created_at', [runId]); return rows; }
  async addArtifact(runId: string, kind: string, artifactPath: string) { await this.pool.query('INSERT INTO artifacts(id,run_id,kind,path) VALUES($1,$2,$3,$4)', [randomUUID(), runId, kind, artifactPath]); }
  async saveHumanRequest(runId: string, kind: 'clarification' | 'approval', id: string, request: unknown) { const table = kind === 'clarification' ? 'clarifications' : 'approvals'; await this.pool.query(`INSERT INTO ${table}(id,run_id,request,status) VALUES($1,$2,$3,'PENDING')`, [id, runId, request]); }
  async answerHumanRequest(runId: string, kind: 'clarification' | 'approval', id: string, answer: unknown) { const table = kind === 'clarification' ? 'clarifications' : 'approvals'; const column = kind === 'clarification' ? 'answer' : 'approved'; await this.pool.query(`UPDATE ${table} SET ${column}=$1,status='ANSWERED',answered_at=now() WHERE id=$2 AND run_id=$3`, [answer, id, runId]); }
  async markRecoverableRuns() { const result = await this.pool.query("UPDATE runs SET status='RECOVERING',current_phase='RECOVERING',failure_reason='Process restarted; manual resume required' WHERE status IN ('OBSERVING','PLANNING','PREPARING','EXECUTING','VERIFYING','COMMITTED','RECOVERING')"); return result.rowCount ?? 0; }
}
interface DbRun { id: string; thread_id: string; original_request: string; target_url: string; status: RunPhase; current_phase: RunPhase; current_step_id: string | null; state: AgentState | null; created_at: Date; started_at: Date | null; finished_at: Date | null; failure_reason: string | null; }
interface DbEvent { id: string; run_id: string; type: string; phase: RunPhase; step_id: string | null; action_id: string | null; checkpoint_id: string | null; payload: Record<string, unknown>; created_at: Date; }
interface DbCheckpoint { id: string; run_id: string; kind: 'SOFT' | 'HARD'; successful: boolean; data: Record<string, unknown>; created_at: Date; }
function mapRun(row: DbRun): RunRecord { const result: RunRecord = { id: row.id, threadId: row.thread_id, originalRequest: row.original_request, targetUrl: row.target_url, status: row.status, currentPhase: row.current_phase, createdAt: row.created_at.toISOString() }; if (row.current_step_id) result.currentStepId = row.current_step_id; if (row.started_at) result.startedAt = row.started_at.toISOString(); if (row.finished_at) result.finishedAt = row.finished_at.toISOString(); if (row.failure_reason) result.failureReason = row.failure_reason; if (row.state) result.state = row.state; return result; }
function mapEvent(row: DbEvent): RuntimeEvent { const event: RuntimeEvent = { id: row.id, runId: row.run_id, type: row.type, phase: row.phase, payload: row.payload, createdAt: row.created_at.toISOString() }; if (row.step_id) event.stepId = row.step_id; if (row.action_id) event.actionId = row.action_id; if (row.checkpoint_id) event.checkpointId = row.checkpoint_id; return event; }
function mapCheckpoint(row: DbCheckpoint): CheckpointRecord { return { id: row.id, runId: row.run_id, kind: row.kind, successful: row.successful, data: row.data, createdAt: row.created_at.toISOString() }; }

export class InMemoryRunRepository implements RunRepository {
  runs = new Map<string, RunRecord>(); events: RuntimeEvent[] = []; checkpoints: CheckpointRecord[] = []; specs: Array<{ runId: string; version: number; spec: TaskSpec }> = [];
  async create(run: RunRecord) { this.runs.set(run.id, structuredClone(run)); } async get(id: string) { const run = this.runs.get(id); return run ? structuredClone(run) : undefined; }
  async updateState(id: string, state: AgentState) { const run = this.runs.get(id); if (!run) throw new Error('Run not found'); run.state = structuredClone(state); run.status = state.phase; run.currentPhase = state.phase; }
  async saveTaskSpec(runId: string, spec: TaskSpec, version: number) { this.specs.push({ runId, version, spec: structuredClone(spec) }); }
  async addEvent(event: RuntimeEvent) { this.events.push(structuredClone(event)); } async listEvents(runId: string) { return this.events.filter((e) => e.runId === runId).map((e) => structuredClone(e)); }
  async saveCheckpoint(c: CheckpointRecord) { this.checkpoints.push(structuredClone(c)); } async getCheckpoint(id: string) { return this.checkpoints.find((c) => c.id === id); }
  async markCheckpointSuccessful(id: string) { const item = this.checkpoints.find((c) => c.id === id); if (item) item.successful = true; }
  async listCheckpoints(runId: string) { return this.checkpoints.filter((c) => c.runId === runId).reverse(); } async listArtifacts() { return []; } async addArtifact() {}
  async saveHumanRequest() {} async answerHumanRequest() {} async markRecoverableRuns() { return 0; }
}
