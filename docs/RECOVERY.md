# Recovery

Failure classification precedes policy. Timeouts and transient CLI failures can retry. `NO_UI_CHANGE` and locate failures reobserve. Wrong targets, navigation drift, and expired sessions roll back. Assertion failures replan or roll back. Repeated `(visual fingerprint, action type, target)` tuples become `LOOP_DETECTED` and the failed fingerprint is fed back to the planner.

Soft checkpoints contain the full agent state, screenshot, URL, action, TaskSpec version and dHash. Hard checkpoints add browser storage state and IndexedDB. A checkpoint only becomes successful after independent visual verification and commit.

Hard rollback stops the old browser, starts a clean isolated profile, restores browser storage, navigates to the checkpoint URL, captures a new observation and compares its fingerprint. A large mismatch fails rollback rather than falsely reporting recovery.

No browser technique can reverse an external business mutation. Production test environments should later implement `EnvironmentRecoveryAdapter` with fixture reset or domain-specific snapshots.
