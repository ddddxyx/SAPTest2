import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

export interface BrowserSession { cdpEndpoint: string; profilePath: string; }
export interface BrowserRuntime {
  start(): Promise<BrowserSession>; stop(): Promise<void>; getCurrentUrl(): Promise<string>;
  getSession(): BrowserSession;
  captureScreenshot(): Promise<Buffer>; saveStorageState(): Promise<string>; restoreStorageState(storagePath: string): Promise<void>;
  navigate(url: string): Promise<void>; startTrace(): Promise<void>; stopTrace(): Promise<string>; goBack(): Promise<void>;
}
export class BrowserSupervisor {
  private process?: ChildProcess; private profilePath?: string;
  constructor(private readonly runRoot: string, private readonly timeoutMs = 30_000) {}
  async start(): Promise<BrowserSession> {
    const port = await freePort(); this.profilePath = path.join(this.runRoot, `browser-profile-${randomUUID()}`); await mkdir(this.profilePath, { recursive: true });
    this.process = spawn(chromium.executablePath(), [`--remote-debugging-port=${port}`, `--user-data-dir=${this.profilePath}`, '--headless=new', '--no-first-run', '--no-default-browser-check', 'about:blank'], { shell: false, windowsHide: true, stdio: 'ignore' });
    const endpoint = await waitForEndpoint(port, this.timeoutMs);
    return { cdpEndpoint: endpoint, profilePath: this.profilePath };
  }
  async stop(): Promise<void> { if (!this.process) return; this.process.kill(); await new Promise<void>((resolve) => { const timer = setTimeout(resolve, 2_000); this.process!.once('close', () => { clearTimeout(timer); resolve(); }); }); this.process = undefined; }
}
export class PlaywrightBrowserRuntime implements BrowserRuntime {
  private browser?: Browser; private context?: BrowserContext; private page?: Page; private session?: BrowserSession;
  constructor(private readonly supervisor: BrowserSupervisor, private readonly runRoot: string) {}
  async start(): Promise<BrowserSession> { this.session = await this.supervisor.start(); this.browser = await chromium.connectOverCDP(this.session.cdpEndpoint); this.context = this.browser.contexts()[0]; if (!this.context) throw new Error('CDP browser has no default context'); this.page = this.context.pages()[0] ?? await this.context.newPage(); return this.session; }
  getSession(): BrowserSession { if (!this.session) throw new Error('Browser is not started'); return this.session; }
  async stop(): Promise<void> { await this.browser?.close().catch(() => undefined); this.browser = undefined; this.context = undefined; this.page = undefined; await this.supervisor.stop(); }
  async getCurrentUrl() { return this.requirePage().url(); }
  captureScreenshot() { return this.requirePage().screenshot({ type: 'png', animations: 'disabled' }); }
  async saveStorageState(): Promise<string> { const target = path.join(this.runRoot, `storage-state-${randomUUID()}.json`); await this.requireContext().storageState({ path: target, indexedDB: true }); return target; }
  async restoreStorageState(storagePath: string): Promise<void> {
    const state = JSON.parse(await readFile(storagePath, 'utf8')) as { cookies?: Parameters<BrowserContext['addCookies']>[0]; origins?: Array<{ origin: string; localStorage: Array<{ name: string; value: string }> }> };
    if (state.cookies?.length) await this.requireContext().addCookies(state.cookies);
    for (const origin of state.origins ?? []) { await this.requirePage().goto(origin.origin); await this.requirePage().evaluate((entries) => { localStorage.clear(); for (const entry of entries) localStorage.setItem(entry.name, entry.value); }, origin.localStorage); }
  }
  async navigate(url: string) { const protocol = new URL(url).protocol; if (!['http:', 'https:'].includes(protocol)) throw new Error('Only http/https navigation is allowed'); await this.requirePage().goto(url, { waitUntil: 'domcontentloaded' }); }
  startTrace() { return this.requireContext().tracing.start({ screenshots: true, snapshots: true, sources: false }); }
  async stopTrace(): Promise<string> { const target = path.join(this.runRoot, `trace-${Date.now()}.zip`); await this.requireContext().tracing.stop({ path: target }); return target; }
  async goBack(): Promise<void> { await this.requirePage().goBack({ waitUntil: 'domcontentloaded' }); }
  private requirePage(): Page { if (!this.page) throw new Error('Browser is not started'); return this.page; }
  private requireContext(): BrowserContext { if (!this.context) throw new Error('Browser is not started'); return this.context; }
}
async function freePort(): Promise<number> { return new Promise((resolve, reject) => { const server = net.createServer(); server.unref(); server.once('error', reject); server.listen(0, '127.0.0.1', () => { const address = server.address(); if (!address || typeof address === 'string') return reject(new Error('No TCP port')); const port = address.port; server.close(() => resolve(port)); }); }); }
async function waitForEndpoint(port: number, timeoutMs: number): Promise<string> { const started = Date.now(); let last: unknown; while (Date.now() - started < timeoutMs) { try { const response = await fetch(`http://127.0.0.1:${port}/json/version`); if (response.ok) { const body = await response.json() as { webSocketDebuggerUrl?: string }; if (body.webSocketDebuggerUrl) return body.webSocketDebuggerUrl; } } catch (error) { last = error; } await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error(`Browser CDP timeout: ${String(last)}`); }

export class FakeBrowserRuntime implements BrowserRuntime {
  url = 'http://example.test'; private frame = Buffer.from('frame');
  async start() { return { cdpEndpoint: 'ws://fake', profilePath: '/fake' }; } async stop() {}
  getSession() { return { cdpEndpoint: 'ws://fake', profilePath: '/fake' }; }
  async getCurrentUrl() { return this.url; } async captureScreenshot() { return this.frame; }
  async saveStorageState() { return '/fake/storage.json'; } async restoreStorageState() {}
  async navigate(url: string) { this.url = url; } async startTrace() {} async stopTrace() { return '/fake/trace.zip'; } async goBack() {}
  setFrame(value: string) { this.frame = Buffer.from(value); }
}
