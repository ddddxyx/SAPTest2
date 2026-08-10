# Midscene Browser CLI integration

The adapter invokes `@midscene/web@1` as an external visual automation tool. The platform owns Chromium and exposes its WebSocket debugger endpoint to both Playwright infrastructure and Midscene through `--cdp`.

Each command is a separate synchronous child process. A promise queue guarantees only one command touches a run's browser session at a time. The process is launched with an argument array, `shell: false`, a timeout and an abort signal. CLI output and duration are persisted with secrets redacted at the logging boundary.

The model bridge maps centralized settings to `MIDSCENE_MODEL_NAME=qwen3-vl-plus`, `MIDSCENE_MODEL_FAMILY=qwen3-vl`, base URL, API key and reasoning flag. Changing the vision provider does not affect runtime business code.

The adapter keeps atomic actions small even though Midscene can accept broad prompts: one click, one input, one selection, or one keypress is the normal transaction boundary. Verification is a separate visual assertion.
