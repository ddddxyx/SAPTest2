CREATE TABLE IF NOT EXISTS runs (
  id uuid PRIMARY KEY, thread_id text NOT NULL UNIQUE, original_request text NOT NULL, target_url text NOT NULL,
  status text NOT NULL, current_phase text NOT NULL, current_step_id text, state jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, finished_at timestamptz, failure_reason text
);
CREATE TABLE IF NOT EXISTS task_spec_versions (
  id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, version integer NOT NULL,
  parent_version integer, change_reason text NOT NULL, spec jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(run_id, version)
);
CREATE TABLE IF NOT EXISTS semantic_steps (
  id text NOT NULL, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, task_spec_version integer NOT NULL,
  status text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(run_id, task_spec_version, id)
);
CREATE TABLE IF NOT EXISTS run_actions (
  id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, step_id text,
  status text NOT NULL, intent jsonb NOT NULL, result jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS checkpoints (
  id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, kind text NOT NULL,
  successful boolean NOT NULL DEFAULT false, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS clarifications (
  id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, request jsonb NOT NULL,
  answer jsonb, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), answered_at timestamptz
);
CREATE TABLE IF NOT EXISTS approvals (
  id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, request jsonb NOT NULL,
  approved boolean, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), answered_at timestamptz
);
CREATE TABLE IF NOT EXISTS runtime_events (
  id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, type text NOT NULL,
  phase text NOT NULL, step_id text, action_id text, checkpoint_id uuid, payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS artifacts (
  id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE, kind text NOT NULL,
  path text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS runtime_events_run_created_idx ON runtime_events(run_id, created_at);
CREATE INDEX IF NOT EXISTS checkpoints_run_created_idx ON checkpoints(run_id, created_at);
