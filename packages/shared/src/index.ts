import { z } from 'zod';

export const runPhases = [
  'CREATED', 'COMPILING_TASK', 'WAITING_CLARIFICATION', 'WAITING_APPROVAL',
  'OBSERVING', 'PLANNING', 'PREPARING', 'EXECUTING', 'VERIFYING', 'COMMITTED',
  'RECOVERING', 'ROLLING_BACK', 'ROLLED_BACK', 'COMPLETED', 'FAILED', 'CANCELLED'
] as const;
export const RunPhaseSchema = z.enum(runPhases);
export type RunPhase = z.infer<typeof RunPhaseSchema>;

export const AmbiguitySchema = z.object({
  id: z.string(),
  description: z.string(),
  source: z.enum(['USER_REQUIREMENT', 'UI_STATE', 'MISSING_DATA', 'BUSINESS_RULE']),
  impact: z.enum(['NONE', 'EXECUTION', 'RESULT', 'IRREVERSIBLE']),
  confidence: z.number().min(0).max(1),
  resolvableByAgent: z.boolean(),
  resolution: z.enum(['INFER', 'OBSERVE_UI', 'USE_DEFAULT', 'ASK_USER', 'ABORT'])
});

export const SemanticStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  preconditions: z.array(z.string()),
  expectedPostconditions: z.array(z.string()),
  requiredInputs: z.array(z.string()),
  constraints: z.array(z.string()),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  clarificationPolicy: z.enum(['AUTO', 'ASK_IF_NEEDED', 'ALWAYS_CONFIRM']),
  status: z.enum(['PENDING', 'RUNNING', 'COMPLETED', 'FAILED'])
});

export const TaskSpecSchema = z.object({
  id: z.string(),
  originalRequest: z.string(),
  normalizedGoal: z.string(),
  successCriteria: z.array(z.object({ id: z.string(), description: z.string() })),
  constraints: z.array(z.object({ id: z.string(), description: z.string() })),
  variables: z.array(z.object({ name: z.string(), value: z.string().optional(), required: z.boolean() })),
  assumptions: z.array(z.object({ id: z.string(), description: z.string() })),
  ambiguities: z.array(AmbiguitySchema),
  steps: z.array(SemanticStepSchema).min(1)
});
export type TaskSpec = z.infer<typeof TaskSpecSchema>;
export type SemanticStep = z.infer<typeof SemanticStepSchema>;
export type Ambiguity = z.infer<typeof AmbiguitySchema>;

export const ActionIntentSchema = z.object({
  id: z.string(), semanticStepId: z.string(),
  type: z.enum(['CLICK', 'INPUT', 'SELECT', 'SCROLL', 'KEYPRESS', 'NAVIGATE', 'OTHER']),
  targetDescription: z.string(), instruction: z.string(), reason: z.string(),
  preconditions: z.array(z.string()), expectedPostconditions: z.array(z.string()),
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']), reversible: z.boolean(),
  compensationHint: z.string().optional()
});
export type ActionIntent = z.infer<typeof ActionIntentSchema>;

export const ObservationSchema = z.object({
  id: z.string(), screenshotPath: z.string(), capturedAt: z.string(), url: z.string().optional(),
  visualFingerprint: z.string(), imageSimilarityToPrevious: z.number().optional()
});
export type Observation = z.infer<typeof ObservationSchema>;

export interface ClarificationRequest {
  id: string; reason: string; question: string; context: string;
  options?: Array<{ id: string; label: string; value: string }>;
  affectedStepId: string; resumeStrategy: 'CONTINUE' | 'REPLAN_STEP' | 'RECOMPILE_TASK';
}
export interface ApprovalRequest {
  id: string; actionSummary: string; riskReason: string; affectedObjects?: string[]; irreversible: boolean;
}
export type FailureType = 'MODEL_TIMEOUT' | 'CLI_FAILURE' | 'LOCATE_FAILED' | 'NO_UI_CHANGE' |
  'WRONG_TARGET' | 'UNEXPECTED_UI' | 'PAGE_NOT_STABLE' | 'NAVIGATION_DRIFT' |
  'SESSION_EXPIRED' | 'ASSERTION_FAILED' | 'LOOP_DETECTED' | 'USER_REJECTED' | 'UNKNOWN';
export interface FailureContext { type: FailureType; message: string; transient: boolean; }
export interface RetryState { actionAttempts: number; stepRecoveryAttempts: number; runRecoveryAttempts: number; totalActions: number; }
export interface VerificationResult { passed: boolean; expected: string[]; reason?: string; rawToolOutput?: string; }
export interface ActionHistoryEntry { action: ActionIntent; beforeFingerprint: string; afterFingerprint?: string; verification?: VerificationResult; }
export interface AgentState {
  runId: string; threadId: string; phase: RunPhase; originalRequest: string; targetUrl: string;
  taskSpec: TaskSpec; taskSpecVersion: number; currentStepId?: string; currentAction?: ActionIntent;
  observation?: Observation; previousObservation?: Observation; checkpointId?: string;
  lastSuccessfulCheckpointId?: string; retry: RetryState; failure?: FailureContext;
  clarification?: ClarificationRequest; approval?: ApprovalRequest;
  completedSteps: string[]; actionHistory: ActionHistoryEntry[]; failedActionFingerprints: string[];
}
export type RuntimeDecision = 'EXECUTE' | 'REOBSERVE' | 'REPLAN' | 'RETRY' | 'ROLLBACK' | 'ASK_USER' | 'ASK_APPROVAL' | 'ABORT';

export interface RuntimeEvent {
  id: string; runId: string; type: string; phase: RunPhase; createdAt: string;
  stepId?: string; actionId?: string; checkpointId?: string; payload: Record<string, unknown>;
}
export interface RunRecord {
  id: string; threadId: string; originalRequest: string; targetUrl: string; status: RunPhase;
  currentPhase: RunPhase; currentStepId?: string; createdAt: string; startedAt?: string;
  finishedAt?: string; failureReason?: string; state?: AgentState;
}

export const CreateRunSchema = z.object({
  targetUrl: z.url().refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), 'Only http/https URLs are allowed'),
  task: z.string().trim().min(3).max(10_000)
});
