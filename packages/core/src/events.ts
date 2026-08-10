import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { AgentState, RuntimeEvent } from '@visual-test/shared';
import type { RunRepository } from './persistence/repository.js';

export class RuntimeEventBus {
  private readonly emitter = new EventEmitter();
  constructor(private readonly repository: RunRepository) { this.emitter.setMaxListeners(100); }
  async emit(type: string, state: AgentState, payload: Record<string, unknown> = {}): Promise<RuntimeEvent> {
    const event: RuntimeEvent = { id: randomUUID(), runId: state.runId, type, phase: state.phase, payload: redact(payload), createdAt: new Date().toISOString() };
    if (state.currentStepId) event.stepId = state.currentStepId; if (state.currentAction?.id) event.actionId = state.currentAction.id; if (state.checkpointId) event.checkpointId = state.checkpointId;
    await this.repository.addEvent(event); this.emitter.emit(state.runId, event); return event;
  }
  subscribe(runId: string, listener: (event: RuntimeEvent) => void): () => void { this.emitter.on(runId, listener); return () => this.emitter.off(runId, listener); }
}
function redact(value: Record<string, unknown>): Record<string, unknown> { return JSON.parse(JSON.stringify(value, (key, item: unknown) => /api.?key|authorization|password|cookie|token/i.test(key) ? '[REDACTED]' : item)) as Record<string, unknown>; }
