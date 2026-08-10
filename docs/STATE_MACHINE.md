# State machine

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> COMPILING_TASK
  COMPILING_TASK --> WAITING_CLARIFICATION: unresolved intent
  WAITING_CLARIFICATION --> COMPILING_TASK: answer / resume
  COMPILING_TASK --> OBSERVING: ready
  OBSERVING --> PLANNING
  PLANNING --> WAITING_APPROVAL: high-risk action
  WAITING_APPROVAL --> PREPARING: approved / resume
  WAITING_APPROVAL --> FAILED: rejected
  PLANNING --> PREPARING: execute
  PREPARING --> EXECUTING
  EXECUTING --> VERIFYING
  VERIFYING --> COMMITTED: passed
  COMMITTED --> OBSERVING: next step
  COMMITTED --> COMPLETED: goal met
  EXECUTING --> RECOVERING: failure
  VERIFYING --> RECOVERING: failure
  RECOVERING --> OBSERVING: reobserve / replan
  RECOVERING --> PREPARING: retry
  RECOVERING --> ROLLING_BACK
  ROLLING_BACK --> ROLLED_BACK: visually verified
  ROLLED_BACK --> OBSERVING
  RECOVERING --> FAILED: budget exhausted
  CREATED --> CANCELLED: cancel
```

Every phase transition emits a persisted runtime event. Retry and total-action budgets prevent an unbounded ReAct loop. Interrupt preparation is a separate node so replay never repeats a browser side effect before `interrupt()`.
