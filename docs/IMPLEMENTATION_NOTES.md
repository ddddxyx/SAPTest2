# Implementation notes

Research was performed on 2026-08-10 before implementation.

- Midscene's current skills documentation identifies `@midscene/web`, `npx @midscene/web`, and `--cdp <ws-endpoint>` as the supported Browser CLI/CDP path. The CLI major is pinned to `@midscene/web@1` at execution time.
- Midscene's current model configuration documents `MIDSCENE_MODEL_REASONING_ENABLED`; the bridge passes it centrally with the Qwen vision configuration.
- LangGraph JS 1.4.9 accepts `StateGraph`, `interrupt()` and `new Command({ resume })`; interrupt nodes replay from their beginning, so preparation and browser side effects are in the preceding node.
- `@langchain/langgraph-checkpoint-postgres` 1.x provides `PostgresSaver.fromConnString()`, requires one-time `setup()`, and owns its internal checkpoint tables.
- Playwright's `connectOverCDP()` attaches to the platform-owned Chromium. Its documented CDP fidelity is lower than Playwright's native protocol, so this runtime limits Playwright to infrastructure functions.

Primary references: [Midscene Skills](https://www.midscenejs.com/skills), [Midscene model configuration](https://midscenejs.com/model-config), [LangGraph JS persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence), and [Playwright BrowserType](https://playwright.dev/docs/api/class-browsertype).
