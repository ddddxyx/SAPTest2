import { randomUUID } from 'node:crypto';
import { ActionIntentSchema, TaskSpecSchema, type ActionIntent, type AgentState, type TaskSpec } from '@visual-test/shared';
import type { ModelProvider } from './model-provider.js';
import { ACTION_PLANNER_SYSTEM, TASK_COMPILER_SYSTEM, TASK_UPDATE_SYSTEM } from './prompts.js';

export class TaskCompiler {
  constructor(private readonly model: ModelProvider) {}
  compile(originalRequest: string): Promise<TaskSpec> {
    return this.model.generateObject({ schema: TaskSpecSchema, schemaName: 'TaskSpec', system: TASK_COMPILER_SYSTEM,
      prompt: `Compile this request. Generate stable string IDs. All step statuses start PENDING.\nRequest: ${originalRequest}` });
  }
  update(previous: TaskSpec, answer: string): Promise<TaskSpec> {
    return this.model.generateObject({ schema: TaskSpecSchema, schemaName: 'TaskSpec', system: TASK_UPDATE_SYSTEM,
      prompt: `Previous TaskSpec:\n${JSON.stringify(previous)}\nClarification answer:\n${answer}\nCreate a new spec; do not mutate history.` });
  }
}
export class ActionPlanner {
  constructor(private readonly model: ModelProvider) {}
  plan(state: AgentState): Promise<ActionIntent> {
    const step = state.taskSpec.steps.find((item) => item.id === state.currentStepId) ?? state.taskSpec.steps.find((item) => item.status !== 'COMPLETED');
    const compact = { goal: state.taskSpec.normalizedGoal, step, url: state.observation?.url,
      visualFingerprint: state.observation?.visualFingerprint, previousAction: state.actionHistory.at(-1)?.action,
      previousFailure: state.failure, retry: state.retry, forbiddenRepeatedActions: state.failedActionFingerprints };
    return this.model.generateObject({ schema: ActionIntentSchema, schemaName: 'ActionIntent', system: ACTION_PLANNER_SYSTEM,
      prompt: `Plan the next single atomic semantic action. Use id ${randomUUID()}.\nContext:\n${JSON.stringify(compact)}` });
  }
}
