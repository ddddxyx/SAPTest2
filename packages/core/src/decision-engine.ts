import { createHash } from 'node:crypto';
import type { ActionIntent, AgentState, FailureContext, FailureType, RuntimeDecision, TaskSpec } from '@visual-test/shared';

export interface DecisionContext { taskSpec: TaskSpec; currentState: AgentState; proposedAction?: ActionIntent; ambiguityScore: number; confidence: number; riskScore: number; reversibilityScore: number; retryCount: number; }
export class DecisionEngine {
  constructor(private readonly limits = { maxTotalActions: 100, maxActionAttempts: 3 }) {}
  decide(context: DecisionContext): RuntimeDecision {
    const unresolved = context.taskSpec.ambiguities.find((item) => item.resolution === 'ASK_USER' && !item.resolvableByAgent && item.impact !== 'NONE');
    if (unresolved) return 'ASK_USER';
    if (context.currentState.retry.totalActions >= this.limits.maxTotalActions || context.retryCount >= this.limits.maxActionAttempts) return 'ABORT';
    if (context.proposedAction?.riskLevel === 'HIGH' || context.riskScore >= 0.8) return 'ASK_APPROVAL';
    if (context.confidence < 0.35) return 'REOBSERVE';
    if (context.ambiguityScore > 0.75) return 'ASK_USER';
    return 'EXECUTE';
  }
}
export function actionFingerprint(visualStateFingerprint: string, action: ActionIntent): string {
  return createHash('sha256').update(`${visualStateFingerprint}|${action.type}|${action.targetDescription.trim().toLowerCase()}`).digest('hex');
}
export class LoopDetector {
  constructor(private readonly threshold = 2) {}
  isLoop(history: string[], candidate: string): boolean { return history.filter((item) => item === candidate).length >= this.threshold; }
}
export class FailureClassifier {
  classify(error: unknown, before?: string, after?: string): FailureContext {
    const message = error instanceof Error ? error.message : String(error);
    let type: FailureType = 'UNKNOWN';
    if (/timeout|abort/i.test(message)) type = 'MODEL_TIMEOUT';
    else if (/locate|element.*not found/i.test(message)) type = 'LOCATE_FAILED';
    else if (/assert/i.test(message)) type = 'ASSERTION_FAILED';
    else if (/cli|exit code|spawn/i.test(message)) type = 'CLI_FAILURE';
    else if (before && after && before === after) type = 'NO_UI_CHANGE';
    return { type, message, transient: ['MODEL_TIMEOUT', 'CLI_FAILURE', 'PAGE_NOT_STABLE'].includes(type) };
  }
}
export class RecoveryPolicy {
  constructor(private readonly maxStepAttempts = 3, private readonly maxRunAttempts = 10) {}
  decide(failure: FailureContext, attempt: number, runAttempt = 0): RuntimeDecision {
    if (runAttempt >= this.maxRunAttempts) return 'ABORT';
    if (attempt >= this.maxStepAttempts) return failure.type === 'WRONG_TARGET' || failure.type === 'SESSION_EXPIRED' ? 'ROLLBACK' : 'ABORT';
    const table: Partial<Record<FailureType, RuntimeDecision>> = {
      MODEL_TIMEOUT: 'RETRY', CLI_FAILURE: failure.transient ? 'RETRY' : 'REPLAN', NO_UI_CHANGE: 'REOBSERVE',
      LOCATE_FAILED: 'REOBSERVE', WRONG_TARGET: 'ROLLBACK', UNEXPECTED_UI: 'REPLAN', PAGE_NOT_STABLE: 'REOBSERVE',
      NAVIGATION_DRIFT: 'ROLLBACK', SESSION_EXPIRED: 'ROLLBACK', ASSERTION_FAILED: 'REPLAN', LOOP_DETECTED: 'REPLAN', USER_REJECTED: 'ABORT'
    };
    return table[failure.type] ?? 'ROLLBACK';
  }
}
