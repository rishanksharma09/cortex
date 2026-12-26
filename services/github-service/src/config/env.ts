import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('8002'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.string().default('info'),
  GITHUB_APP_ID: z.string(),
  GITHUB_WEBHOOK_SECRET: z.string(),
  GITHUB_PRIVATE_KEY: z.string(),
  KAFKA_BROKER_URL: z.string(),
  KAFKA_GROUP_ID: z.string().default('github-service-group'),
  DATABASE_URL: z.string(),
  AI_REVIEW_SERVICE_URL: z.string().url().default('http://localhost:8007'),
});

const parseEnv = () => {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    throw new Error(`Invalid environment variables: ${JSON.stringify(parsed.error.format())}`);
  }

  return parsed.data;
};

export const env = parseEnv();
