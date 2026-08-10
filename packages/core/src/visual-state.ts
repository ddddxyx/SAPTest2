import sharp from 'sharp';
import { createHash } from 'node:crypto';
import type { BrowserRuntime } from './browser-runtime.js';

export async function dHash(buffer: Buffer): Promise<string> {
  try {
    const pixels = await sharp(buffer).resize(9, 8, { fit: 'fill' }).grayscale().raw().toBuffer();
    let bits = ''; for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) bits += pixels[y * 9 + x]! > pixels[y * 9 + x + 1]! ? '1' : '0';
    return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
  } catch { return createHash('sha256').update(buffer).digest('hex').slice(0, 16); }
}
export function fingerprintSimilarity(left: string, right: string): number { if (left.length !== right.length) return left === right ? 1 : 0; let equal = 0; for (let i = 0; i < left.length; i += 1) if (left[i] === right[i]) equal += 1; return equal / left.length; }
export class UIStabilizer {
  constructor(private readonly intervalMs = 350, private readonly maxWaitMs = 5_000, private readonly threshold = 0.98, private readonly consecutive = 2) {}
  async wait(runtime: BrowserRuntime, signal?: AbortSignal): Promise<{ stable: boolean; fingerprint: string }> {
    const started = Date.now(); let previous = ''; let stableFrames = 0;
    while (Date.now() - started < this.maxWaitMs) { if (signal?.aborted) throw signal.reason; const fingerprint = await dHash(await runtime.captureScreenshot()); if (previous && fingerprintSimilarity(previous, fingerprint) >= this.threshold) stableFrames += 1; else stableFrames = 0; if (stableFrames >= this.consecutive) return { stable: true, fingerprint }; previous = fingerprint; await new Promise((resolve) => setTimeout(resolve, this.intervalMs)); }
    return { stable: false, fingerprint: previous };
  }
}
