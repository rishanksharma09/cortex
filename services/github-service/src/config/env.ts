import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('3000'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.string().default('info'),
  GITHUB_APP_ID: z.string(),
  GITHUB_WEBHOOK_SECRET: z.string(),
  GITHUB_PRIVATE_KEY: z.string(),
  KAFKA_BROKER_URL: z.string(),
  KAFKA_GROUP_ID: z.string().default('github-service-group'),
  DATABASE_URL: z.string(),
});

const parseEnv = () => {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    console.error('Invalid environment variables:', parsed.error.format());
    process.exit(1);
  }

  return parsed.data;
};

export const env = parseEnv();
