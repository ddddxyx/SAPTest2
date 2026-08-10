import 'dotenv/config';
import { z } from 'zod';

const optionalUrl = z.string().url().or(z.literal('')).default('');
const optionalSecret = z.string().default('');

export const ConfigSchema = z.object({
  DATABASE_URL: z.string().min(1), ARTIFACT_ROOT: z.string().min(1),
  API_HOST: z.string().default('0.0.0.0'), API_PORT: z.coerce.number().int().positive().default(3001),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  PLANNER_PROVIDER: z.literal('openai-compatible').default('openai-compatible'),
  PLANNER_MODEL: z.string().default('qwen3.7-plus'), PLANNER_BASE_URL: optionalUrl, PLANNER_API_KEY: optionalSecret,
  MODEL_TIMEOUT: z.coerce.number().positive().default(60_000), MODEL_RETRY: z.coerce.number().int().min(0).max(5).default(2),
  MIDSCENE_MODEL_NAME: z.string().default('qwen3-vl-plus'), MIDSCENE_MODEL_FAMILY: z.string().default('qwen3-vl'),
  MIDSCENE_MODEL_BASE_URL: optionalUrl, MIDSCENE_MODEL_API_KEY: optionalSecret,
  MIDSCENE_MODEL_REASONING_ENABLED: z.enum(['true', 'false', 'default']).default('false'),
  MIDSCENE_COMMAND_TIMEOUT: z.coerce.number().positive().default(120_000),
  BROWSER_START_TIMEOUT: z.coerce.number().positive().default(30_000), UI_STABLE_TIMEOUT: z.coerce.number().positive().default(5_000),
  RUN_TIMEOUT: z.coerce.number().positive().default(900_000), MAX_CONCURRENT_RUNS: z.coerce.number().int().positive().default(2),
  MAX_ACTION_ATTEMPTS: z.coerce.number().int().positive().default(3),
  MAX_RECOVERY_ATTEMPTS_PER_STEP: z.coerce.number().int().positive().default(3),
  MAX_RECOVERY_ATTEMPTS_PER_RUN: z.coerce.number().int().positive().default(10),
  MAX_TOTAL_ACTIONS: z.coerce.number().int().positive().default(100)
});
export type AppConfig = z.infer<typeof ConfigSchema>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig { return ConfigSchema.parse(env); }
export function modelStatus(config: AppConfig) {
  return { planner: config.PLANNER_API_KEY ? 'Configured' : 'Not Configured', midscene: config.MIDSCENE_MODEL_API_KEY ? 'Configured' : 'Not Configured' };
}
