import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { MemorySaver } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import type { AgentState, RunRecord } from '@visual-test/shared';
import { ActionPlanner, BrowserSupervisor, DecisionEngine, DefaultCheckpointManager, emptyTaskSpec, LocalFileArtifactStore, MidsceneCliAdapter, MidsceneModelConfigBridge, OpenAICompatibleModelProvider, PlaywrightBrowserRuntime, StatefulAgentRuntime, TaskCompiler, UIStabilizer, type AppConfig, type BrowserRuntime, type HumanResponse, type RunRepository, type RuntimeEventBus, type VisualAutomationTool } from '@visual-test/core';

interface Execution { abort: AbortController; browser: BrowserRuntime; visual: VisualAutomationTool; }
export class RunCoordinator {
  private active = 0; private readonly queue: Array<() => void> = []; private readonly executions = new Map<string, Execution>();
  constructor(private readonly config: AppConfig, private readonly repository: RunRepository, private readonly events: RuntimeEventBus, private readonly checkpointer: PostgresSaver | MemorySaver) {}
  async create(targetUrl: string, task: string): Promise<RunRecord> {
    const id = randomUUID(); const run: RunRecord = { id, threadId: randomUUID(), originalRequest: task, targetUrl, status: 'CREATED', currentPhase: 'CREATED', createdAt: new Date().toISOString() };
    await this.repository.create(run); await this.events.emit('RUN_CREATED', initialState(run)); void this.schedule(() => this.execute(run)); return run;
  }
  async resume(run: RunRecord, response: HumanResponse): Promise<void> { await this.schedule(() => this.execute(run, response)); }
  async cancel(runId: string): Promise<void> { const execution = this.executions.get(runId); execution?.abort.abort(new Error('Run cancelled')); await execution?.visual.disconnect().catch(() => undefined); await execution?.browser.stop().catch(() => undefined); const run = await this.repository.get(runId); if (run?.state) { const state = { ...run.state, phase: 'CANCELLED' as const }; await this.repository.updateState(runId, state); await this.events.emit('RUN_CANCELLED', state); } }
  private async schedule(work: () => Promise<void>) { if (this.active >= this.config.MAX_CONCURRENT_RUNS) await new Promise<void>((resolve) => this.queue.push(resolve)); this.active += 1; try { await work(); } finally { this.active -= 1; this.queue.shift()?.(); } }
  private async execute(run: RunRecord, response?: HumanResponse): Promise<void> {
    const abort = new AbortController(); const timeout = setTimeout(() => abort.abort(new Error('RUN_TIMEOUT')), this.config.RUN_TIMEOUT); const built = this.build(run.id); this.executions.set(run.id, { abort, browser: built.browser, visual: built.visual });
    try { if (response) await built.runtime.resume(run.threadId, response, abort.signal); else await built.runtime.start(run.state ?? initialState(run), abort.signal); }
    catch (error) { const latest = await this.repository.get(run.id); if (latest?.state) { const cancelled = abort.signal.aborted; const state = { ...latest.state, phase: cancelled ? 'CANCELLED' as const : 'FAILED' as const, failure: { type: 'UNKNOWN' as const, message: error instanceof Error ? error.message : String(error), transient: false } }; await this.repository.updateState(run.id, state); await this.events.emit(cancelled ? 'RUN_CANCELLED' : 'RUN_FAILED', state); } await built.visual.disconnect().catch(() => undefined); await built.browser.stop().catch(() => undefined); }
    finally { clearTimeout(timeout); this.executions.delete(run.id); }
  }
  private build(runId: string) {
    const runRoot = path.resolve(this.config.ARTIFACT_ROOT, 'runs', runId, 'browser'); const artifacts = new LocalFileArtifactStore(this.config.ARTIFACT_ROOT, (kind, artifactPath) => this.repository.addArtifact(runId, kind, artifactPath));
    const browser = new PlaywrightBrowserRuntime(new BrowserSupervisor(runRoot, this.config.BROWSER_START_TIMEOUT), runRoot);
    const bridge = new MidsceneModelConfigBridge({ name: this.config.MIDSCENE_MODEL_NAME, family: this.config.MIDSCENE_MODEL_FAMILY, baseUrl: this.config.MIDSCENE_MODEL_BASE_URL, apiKey: this.config.MIDSCENE_MODEL_API_KEY, reasoningEnabled: this.config.MIDSCENE_MODEL_REASONING_ENABLED });
    const visual = new MidsceneCliAdapter(bridge, artifacts, this.config.MIDSCENE_COMMAND_TIMEOUT);
    const provider = new OpenAICompatibleModelProvider({ apiKey: this.config.PLANNER_API_KEY, baseUrl: this.config.PLANNER_BASE_URL, model: this.config.PLANNER_MODEL, timeoutMs: this.config.MODEL_TIMEOUT, retries: this.config.MODEL_RETRY });
    const checkpoints = new DefaultCheckpointManager(this.repository, artifacts, browser);
    const runtime = new StatefulAgentRuntime({ compiler: new TaskCompiler(provider), planner: new ActionPlanner(provider), decision: new DecisionEngine({ maxTotalActions: this.config.MAX_TOTAL_ACTIONS, maxActionAttempts: this.config.MAX_ACTION_ATTEMPTS }), browser, visual, checkpoints, artifacts, repository: this.repository, events: this.events, checkpointer: this.checkpointer, stabilizer: new UIStabilizer(350, this.config.UI_STABLE_TIMEOUT), recoveryLimits: { maxStepAttempts: this.config.MAX_RECOVERY_ATTEMPTS_PER_STEP, maxRunAttempts: this.config.MAX_RECOVERY_ATTEMPTS_PER_RUN } });
    return { runtime, browser, visual };
  }
}
function initialState(run: RunRecord): AgentState { return { runId: run.id, threadId: run.threadId, phase: 'CREATED', originalRequest: run.originalRequest, targetUrl: run.targetUrl, taskSpec: emptyTaskSpec(run.originalRequest), taskSpecVersion: 0, retry: { actionAttempts: 0, stepRecoveryAttempts: 0, runRecoveryAttempts: 0, totalActions: 0 }, completedSteps: [], actionHistory: [], failedActionFingerprints: [] }; }
