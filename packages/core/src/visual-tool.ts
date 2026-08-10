import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { ActionIntent, VerificationResult } from '@visual-test/shared';
import type { ArtifactStore } from './artifact.js';

export interface ToolResult { ok: boolean; stdout: string; stderr: string; exitCode: number; durationMs: number; artifactPath?: string; }
export interface ScreenshotResult extends ToolResult { screenshotPath?: string; }
export interface ConnectInput { cdpEndpoint: string; url: string; runId: string; }
export interface VisualActionRequest { runId: string; action: ActionIntent; signal?: AbortSignal; }
export interface VisualAssertionRequest { runId: string; expected: string[]; signal?: AbortSignal; }
export interface VisualAutomationTool {
  connect(input: ConnectInput): Promise<ToolResult>; screenshot(): Promise<ScreenshotResult>;
  act(input: VisualActionRequest): Promise<ToolResult>; assert(input: VisualAssertionRequest): Promise<VerificationResult>;
  disconnect(): Promise<void>;
}
export interface CommandRunnerInput { command: string; args: string[]; env: NodeJS.ProcessEnv; timeoutMs: number; signal?: AbortSignal; }
export type CommandRunner = (input: CommandRunnerInput) => Promise<ToolResult>;
export const spawnCommand: CommandRunner = (input) => new Promise((resolve, reject) => {
  const started = Date.now();
  const child = spawn(input.command, input.args, { env: input.env, shell: false, windowsHide: true, signal: input.signal });
  let stdout = ''; let stderr = ''; let settled = false;
  const timer = setTimeout(() => child.kill(), input.timeoutMs);
  child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
  child.once('error', (error) => { clearTimeout(timer); if (!settled) { settled = true; reject(error); } });
  child.once('close', (code) => { clearTimeout(timer); if (!settled) { settled = true; resolve({ ok: code === 0, stdout, stderr, exitCode: code ?? -1, durationMs: Date.now() - started }); } });
});

export interface MidsceneModelSettings { name: string; family: string; baseUrl: string; apiKey: string; reasoningEnabled: 'true' | 'false' | 'default'; }
export class MidsceneModelConfigBridge {
  constructor(private readonly settings: MidsceneModelSettings) {}
  toEnvironment(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
    return { ...base, MIDSCENE_MODEL_NAME: this.settings.name, MIDSCENE_MODEL_FAMILY: this.settings.family,
      MIDSCENE_MODEL_BASE_URL: this.settings.baseUrl, MIDSCENE_MODEL_API_KEY: this.settings.apiKey,
      MIDSCENE_MODEL_REASONING_ENABLED: this.settings.reasoningEnabled };
  }
}

export class MidsceneCliAdapter implements VisualAutomationTool {
  private session?: ConnectInput; private queue = Promise.resolve();
  constructor(private readonly bridge: MidsceneModelConfigBridge, private readonly artifacts: ArtifactStore,
    private readonly timeoutMs = 120_000, private readonly runner: CommandRunner = spawnCommand,
    private readonly executable = process.platform === 'win32' ? 'npx.cmd' : 'npx') {}
  private serialized<T>(work: () => Promise<T>): Promise<T> { const result = this.queue.then(work, work); this.queue = result.then(() => undefined, () => undefined); return result; }
  private args(command: string, values: string[] = []): string[] {
    if (!this.session) throw new Error('Midscene is not connected');
    return ['-y', '@midscene/web@1', '--cdp', this.session.cdpEndpoint, command, ...values];
  }
  private async execute(command: string, values: string[] = [], signal?: AbortSignal): Promise<ToolResult> {
    if (!this.session) throw new Error('Midscene is not connected');
    const result = await this.runner({ command: this.executable, args: this.args(command, values), env: this.bridge.toEnvironment(), timeoutMs: this.timeoutMs, ...(signal ? { signal } : {}) });
    const name = `${Date.now()}-${command}-${randomUUID()}.json`;
    const artifactPath = await this.artifacts.saveJson(this.session.runId, 'midscene', name, { command, args: this.args(command, values), ...result });
    return { ...result, artifactPath };
  }
  connect(input: ConnectInput): Promise<ToolResult> { return this.serialized(async () => { this.session = input; return this.execute('connect', ['--url', input.url]); }); }
  screenshot(): Promise<ScreenshotResult> { return this.serialized(async () => this.execute('take_screenshot')); }
  act(input: VisualActionRequest): Promise<ToolResult> { return this.serialized(async () => this.execute('act', ['--prompt', input.action.instruction], input.signal)); }
  assert(input: VisualAssertionRequest): Promise<VerificationResult> { return this.serialized(async () => {
    const result = await this.execute('assert', ['--prompt', input.expected.join('\n')], input.signal);
    return { passed: result.ok, expected: input.expected, reason: result.ok ? 'Visual assertion passed' : result.stderr || result.stdout, rawToolOutput: result.stdout };
  }); }
  async disconnect(): Promise<void> { await this.serialized(async () => { if (this.session) await this.execute('disconnect'); this.session = undefined; }); }
}

export class FakeVisualAutomationTool implements VisualAutomationTool {
  actions: ActionIntent[] = [];
  async connect(): Promise<ToolResult> { return okResult(); }
  async screenshot(): Promise<ScreenshotResult> { return okResult(); }
  async act(input: VisualActionRequest): Promise<ToolResult> { this.actions.push(input.action); return okResult(); }
  async assert(input: VisualAssertionRequest): Promise<VerificationResult> { return { passed: true, expected: input.expected }; }
  async disconnect(): Promise<void> {}
}
function okResult(): ToolResult { return { ok: true, stdout: '', stderr: '', exitCode: 0, durationMs: 0 }; }
