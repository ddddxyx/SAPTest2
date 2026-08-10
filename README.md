# Visual Stateful UI Testing Platform

A browser UI testing MVP that compiles natural-language requirements into a typed `TaskSpec`, executes one visual action per transaction through the Midscene Browser CLI, verifies the resulting screen, and persists enough state to pause, recover, roll back, and resume.

The agent never uses DOM, CSS, XPath, Playwright locators, ARIA, or accessibility-tree information to choose or execute a test action. Playwright is restricted to browser infrastructure: CDP lifecycle, navigation, screenshots, storage state, IndexedDB, tracing, and browser-state restoration.

```mermaid
flowchart LR
  U["Natural-language test"] --> TC["Task Compiler"]
  TC --> TS["Versioned TaskSpec"]
  TS --> LG["LangGraph runtime"]
  LG --> D["Decision engine"]
  D --> M["Midscene CLI"]
  M --> B["CDP Chromium"]
  B --> V["Visual verification"]
  V --> C["Checkpoint / recovery"]
  C --> LG
```

## Repository

```text
apps/api          Fastify REST API, SSE and in-process run coordinator
apps/web          React/Vite operator UI
apps/demo-target  Deterministic local test target
packages/shared   Zod schemas and runtime contracts
packages/core     model, compiler, graph, browser, Midscene, checkpoint, recovery, persistence
docs              architecture and operating details
scripts           model verification and opt-in Midscene smoke test
```

## Run locally

Prerequisites: Node.js 22+, pnpm 11+, PostgreSQL 15+ installed locally, and a Chromium runtime installed by Playwright. Docker is not used.

```powershell
Copy-Item .env.example .env
pnpm install
pnpm db:setup
pnpm browser:install
pnpm dev
```

Open the platform at `http://localhost:5173`; the demo target runs at `http://localhost:4173`; the API runs at `http://localhost:3001`.

Before `pnpm db:setup`, edit `.env` and replace the username/password in `DATABASE_URL` with your local PostgreSQL credentials. `db:setup` connects to the standard `postgres` maintenance database, creates `visual_test` when necessary, then applies all application tables. Later schema updates only require `pnpm db:migrate`.

The service starts without model keys and exposes both models as `Not Configured`. Creating a real run then fails with a clear configuration error. Configure keys before executing:

```env
PLANNER_MODEL=qwen3.7-plus
PLANNER_BASE_URL=https://your-openai-compatible-endpoint/v1
PLANNER_API_KEY=...

MIDSCENE_MODEL_NAME=qwen3-vl-plus
MIDSCENE_MODEL_FAMILY=qwen3-vl
MIDSCENE_MODEL_BASE_URL=https://your-vision-endpoint/v1
MIDSCENE_MODEL_API_KEY=...
MIDSCENE_MODEL_REASONING_ENABLED=false
```

Core environment variables are documented in [.env.example](./.env.example). `DATABASE_URL` and `ARTIFACT_ROOT` are required; timeouts, retry budgets and concurrency have bounded defaults. See [Local PostgreSQL setup](./docs/LOCAL_POSTGRESQL.md) for installation and troubleshooting.

## Midscene integration

The pinned CLI major is `@midscene/web@1`. Every invocation is synchronous and serialized per run:

```text
npx -y @midscene/web@1 --cdp <ws-endpoint> connect --url <target>
npx -y @midscene/web@1 --cdp <ws-endpoint> take_screenshot
npx -y @midscene/web@1 --cdp <ws-endpoint> act --prompt <one semantic action>
npx -y @midscene/web@1 --cdp <ws-endpoint> assert --prompt <postconditions>
npx -y @midscene/web@1 --cdp <ws-endpoint> disconnect
```

Commands use `spawn(command, args, { shell: false })`; user content is only an argument value. Stdout, stderr, exit code, duration, and arguments are saved under the run's `midscene/` artifacts.

## Human in the loop

`WAITING_CLARIFICATION` means the intent or target is ambiguous. `WAITING_APPROVAL` means the action is understood but risky. The runtime prepares and persists the request before calling LangGraph `interrupt()`. If a browser exists, it creates a hard checkpoint and releases the browser. The UI submits the answer or decision to the dedicated endpoint, which resumes the same LangGraph `thread_id` with `Command({ resume })`.

## Recovery and rollback

Every action creates a soft checkpoint; high-risk and human-interrupt boundaries create hard checkpoints with screenshot, URL, storage state and IndexedDB. Recovery is failure-specific and bounded. Hard rollback launches a clean browser, restores storage, navigates to the checkpoint URL, captures a new screenshot, and verifies visual similarity. Soft navigation rollback uses browser history and verifies the resulting screenshot.

Browser rollback cannot undo server-side business effects such as a sent email, submitted payment, or database mutation. The `EnvironmentRecoveryAdapter` boundary is reserved for future fixture/database recovery; the MVP intentionally does not implement it.

## Demo scenarios

- Normal: sign in and create a user.
- Clarification: “禁用张三” sees three same-name users in different departments and must ask which one.
- Approval: disabling a user is high risk and must pause for explicit approval.
- Retry/replan: fake-driven integration tests cover classified recovery decisions and bounded replanning.
- Rollback: checkpoint tests cover hard state capture; runtime recovery implements verified hard and soft browser rollback.

## Quality commands

```text
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm model:verify
pnpm smoke:midscene
```

`pnpm test` never calls a paid model. `pnpm smoke:midscene` skips cleanly unless `MIDSCENE_MODEL_API_KEY` is present.

## MVP limitations

- Browser-only; no Android, iOS, desktop, Redis, Temporal, distributed workers, or Kubernetes.
- Artifact storage is local filesystem, so a multi-host deployment needs a future artifact adapter.
- The in-process scheduler loses queued (not persisted graph) work on process exit; in-flight runs are marked recoverable and require manual resume.
- Browser restoration reproduces browser state, not external server-side side effects.
- Real Midscene success depends on the configured VLM, target-site stability, Chrome availability and the exact CLI patch release resolved by `@midscene/web@1`.

See [architecture](./docs/ARCHITECTURE.md), [state machine](./docs/STATE_MACHINE.md), [recovery](./docs/RECOVERY.md), [TaskSpec](./docs/TASK_SPEC.md), and [Midscene integration](./docs/MIDSCENE_INTEGRATION.md).
