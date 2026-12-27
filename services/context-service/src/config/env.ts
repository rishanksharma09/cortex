import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.string().default('3004'),
  KAFKA_BROKERS: z.string(),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  GITHUB_APP_ID: z.string(),
  GITHUB_PRIVATE_KEY: z.string(),
  INDEXING_SERVICE_URL: z.string().url().default('http://localhost:8006'),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('? Invalid environment variables:', _env.error.format());
  process.exit(1);
}

export const env = _env.data;
