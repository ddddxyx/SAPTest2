import { z } from 'zod';

export interface ModelTextRequest { system?: string; prompt: string; temperature?: number; signal?: AbortSignal; }
export interface ModelTextResponse { text: string; model: string; usage?: Record<string, number>; }
export interface StructuredModelRequest<T> extends ModelTextRequest { schema: z.ZodType<T>; schemaName: string; }
export interface ModelProvider {
  id: string;
  generateText(request: ModelTextRequest): Promise<ModelTextResponse>;
  generateObject<T>(request: StructuredModelRequest<T>): Promise<T>;
}
export class ModelOutputInvalidError extends Error { override name = 'ModelOutputInvalidError'; }

export interface OpenAICompatibleOptions { apiKey: string; baseUrl: string; model: string; timeoutMs: number; retries: number; fetchImpl?: typeof fetch; }
export class OpenAICompatibleModelProvider implements ModelProvider {
  readonly id = 'openai-compatible';
  private readonly fetchImpl: typeof fetch;
  constructor(private readonly options: OpenAICompatibleOptions) { this.fetchImpl = options.fetchImpl ?? fetch; }
  async generateText(request: ModelTextRequest): Promise<ModelTextResponse> {
    if (!this.options.apiKey || !this.options.baseUrl) throw new Error('Planner model is not configured');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('MODEL_TIMEOUT')), this.options.timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal;
    try {
      const response = await this.fetchImpl(`${this.options.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.options.apiKey}` },
        body: JSON.stringify({ model: this.options.model, temperature: request.temperature ?? 0,
          messages: [{ role: 'system', content: request.system ?? 'You are a precise testing agent.' }, { role: 'user', content: request.prompt }] })
      });
      if (!response.ok) throw new Error(`Model HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
      const body = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1), usage: z.record(z.string(), z.number()).optional() }).parse(await response.json());
      const result: ModelTextResponse = { text: body.choices[0]!.message.content, model: this.options.model };
      if (body.usage) result.usage = body.usage;
      return result;
    } finally { clearTimeout(timeout); }
  }
  async generateObject<T>(request: StructuredModelRequest<T>): Promise<T> {
    let last = '';
    for (let attempt = 0; attempt <= this.options.retries; attempt += 1) {
      const repair = attempt === 0 ? '' : `\nPrevious invalid response:\n${last.slice(0, 2000)}\nReturn corrected JSON only.`;
      const response = await this.generateText({ ...request, prompt: `${request.prompt}\nJSON schema:\n${JSON.stringify(z.toJSONSchema(request.schema))}${repair}` });
      last = response.text;
      try { return request.schema.parse(parseJson(response.text)); } catch { /* bounded repair retry */ }
    }
    throw new ModelOutputInvalidError(`MODEL_OUTPUT_INVALID for ${request.schemaName}`);
  }
}
function parseJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}
export class ScriptedFakeModelProvider implements ModelProvider {
  readonly id = 'scripted-fake'; private cursor = 0;
  constructor(private readonly outputs: unknown[]) {}
  async generateText(): Promise<ModelTextResponse> { return { text: JSON.stringify(this.outputs[this.cursor++] ?? {}), model: 'fake' }; }
  async generateObject<T>(request: StructuredModelRequest<T>): Promise<T> { return request.schema.parse(this.outputs[this.cursor++]); }
}
