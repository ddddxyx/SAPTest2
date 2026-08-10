import { randomUUID } from 'node:crypto';
import type { AgentState, Observation } from '@visual-test/shared';
import type { ArtifactStore } from './artifact.js';
import type { BrowserRuntime } from './browser-runtime.js';
import type { CheckpointRecord, RunRepository } from './persistence/repository.js';
import { dHash, fingerprintSimilarity } from './visual-state.js';

export interface CheckpointManager {
  createSoftCheckpoint(state: AgentState): Promise<CheckpointRecord>; createHardCheckpoint(state: AgentState): Promise<CheckpointRecord>;
  getCheckpoint(id: string): Promise<CheckpointRecord>; getLatestSuccessful(runId: string): Promise<CheckpointRecord>;
  getLatestHardCheckpoint(runId: string): Promise<CheckpointRecord>; restoreHardCheckpoint(checkpoint: CheckpointRecord, targetUrl?: string): Promise<Observation>;
}
export class DefaultCheckpointManager implements CheckpointManager {
  constructor(private readonly repository: RunRepository, private readonly artifacts: ArtifactStore, private readonly browser: BrowserRuntime) {}
  async createSoftCheckpoint(state: AgentState) { return this.create('SOFT', state, false); }
  async createHardCheckpoint(state: AgentState) { return this.create('HARD', state, true); }
  private async create(kind: 'SOFT' | 'HARD', state: AgentState, withStorage: boolean): Promise<CheckpointRecord> {
    const id = randomUUID(); const screenshot = await this.browser.captureScreenshot(); const screenshotPath = await this.artifacts.saveScreenshot(state.runId, `checkpoint-${id}`, screenshot);
    const storageStatePath = withStorage ? await this.browser.saveStorageState() : undefined;
    const data: Record<string, unknown> = { state, screenshotPath, url: await this.browser.getCurrentUrl(), visualFingerprint: await dHash(screenshot), taskSpecVersion: state.taskSpecVersion };
    if (storageStatePath) data.storageStatePath = storageStatePath;
    const checkpoint: CheckpointRecord = { id, runId: state.runId, kind, successful: false, data, createdAt: new Date().toISOString() };
    await this.repository.saveCheckpoint(checkpoint); return checkpoint;
  }
  async getCheckpoint(id: string) { const checkpoint = await this.repository.getCheckpoint(id); if (!checkpoint) throw new Error('Checkpoint not found'); return checkpoint; }
  async getLatestSuccessful(runId: string) { const item = (await this.repository.listCheckpoints(runId)).find((c) => c.successful); if (!item) throw new Error('No successful checkpoint'); return item; }
  async getLatestHardCheckpoint(runId: string) { const item = (await this.repository.listCheckpoints(runId)).find((c) => c.kind === 'HARD'); if (!item) throw new Error('No hard checkpoint'); return item; }
  async restoreHardCheckpoint(checkpoint: CheckpointRecord, targetUrl?: string): Promise<Observation> {
    if (checkpoint.kind !== 'HARD') throw new Error('Hard checkpoint required'); await this.browser.stop(); await this.browser.start();
    const storage = checkpoint.data.storageStatePath; if (typeof storage === 'string') await this.browser.restoreStorageState(storage);
    const url = targetUrl ?? checkpoint.data.url; if (typeof url !== 'string') throw new Error('Checkpoint URL missing'); await this.browser.navigate(url);
    const screenshot = await this.browser.captureScreenshot(); const fingerprint = await dHash(screenshot); const expected = String(checkpoint.data.visualFingerprint ?? '');
    if (expected && fingerprintSimilarity(expected, fingerprint) < 0.45) throw new Error('Rollback state verification failed');
    return { id: randomUUID(), screenshotPath: await this.artifacts.saveScreenshot(checkpoint.runId, `rollback-${Date.now()}`, screenshot), capturedAt: new Date().toISOString(), url, visualFingerprint: fingerprint, imageSimilarityToPrevious: expected ? fingerprintSimilarity(expected, fingerprint) : undefined };
  }
}
