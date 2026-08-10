# Architecture

```mermaid
flowchart TD
  U["User"] --> UI["Web UI"]
  UI --> API["Fastify API + SSE"]
  API --> TC["Task Compiler"]
  TC --> LG["LangGraph Stateful Runtime"]
  LG --> DE["Deterministic Decision Engine"]
  DE --> MT["Midscene CLI Adapter"]
  MT --> B["Chromium"]
  LG --> BR["Playwright Browser Runtime"]
  BR --> B
  LG --> CP["UI Checkpoint Manager"]
  CP --> PG[("PostgreSQL")]
  CP --> FS["Local Artifact Store"]
  LG --> HITL["Human-in-the-Loop"]
  HITL --> UI
```

The code intentionally separates LangGraph checkpoints (graph state, interrupts, replay) from application checkpoints (screenshot, visual fingerprint, URL, storage and browser metadata). Core boundaries are dependency-injected. PostgreSQL and local files are adapters, not business logic.

Planning has three layers: the compiler determines what must be achieved, semantic steps express the business-level plan, and the action planner chooses one visual action after observing the current screen. A rule-first decision engine gates that action before any side effect.
