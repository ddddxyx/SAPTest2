import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';

export interface ArtifactStore {
  saveScreenshot(runId: string, name: string, data: Buffer): Promise<string>;
  saveJson(runId: string, kind: string, name: string, data: unknown): Promise<string>;
  saveText(runId: string, kind: string, name: string, data: string): Promise<string>;
  saveTrace(runId: string, sourcePath: string): Promise<string>;
}
export class LocalFileArtifactStore implements ArtifactStore {
  readonly root: string;
  constructor(root: string, private readonly onSaved?: (kind: string, target: string) => Promise<void>) { this.root = path.resolve(root); }
  private resolve(runId: string, kind: string, name: string): string {
    for (const value of [runId, kind, name]) if (!/^[a-zA-Z0-9._-]+$/.test(value)) throw new Error('Unsafe artifact path segment');
    const target = path.resolve(this.root, 'runs', runId, kind, name);
    if (!target.startsWith(`${this.root}${path.sep}`)) throw new Error('Artifact path traversal blocked');
    return target;
  }
  private async save(runId: string, kind: string, name: string, data: string | Buffer): Promise<string> {
    const target = this.resolve(runId, kind, name); await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, data); await this.onSaved?.(kind, target); return target;
  }
  saveScreenshot(runId: string, name: string, data: Buffer) { return this.save(runId, 'screenshots', name.endsWith('.png') ? name : `${name}.png`, data); }
  saveJson(runId: string, kind: string, name: string, data: unknown) { return this.save(runId, kind, name.endsWith('.json') ? name : `${name}.json`, JSON.stringify(data, null, 2)); }
  saveText(runId: string, kind: string, name: string, data: string) { return this.save(runId, kind, name, data); }
  async saveTrace(runId: string, sourcePath: string) { const target = this.resolve(runId, 'traces', path.basename(sourcePath)); await mkdir(path.dirname(target), { recursive: true }); await copyFile(sourcePath, target); await this.onSaved?.('traces', target); return target; }
  async read(relativePath: string) { const target = path.resolve(this.root, relativePath); if (!target.startsWith(`${this.root}${path.sep}`)) throw new Error('Artifact path traversal blocked'); return readFile(target); }
}
