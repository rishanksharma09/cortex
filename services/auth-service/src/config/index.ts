import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(8001),
  GRPC_PORT: z.coerce.number().default(9001),
  
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid connection string URL"),
  
  GITHUB_CLIENT_ID: z.string().min(1, "GITHUB_CLIENT_ID is required"),
  GITHUB_CLIENT_SECRET: z.string().min(1, "GITHUB_CLIENT_SECRET is required"),
  GITHUB_CALLBACK_URL: z.string().url("GITHUB_CALLBACK_URL must be a valid URL"),
  
  JWT_PRIVATE_KEY: z.string().min(1, "JWT_PRIVATE_KEY is required").transform((val) => val.replace(/\\n/g, "\n")),
  JWT_PUBLIC_KEY: z.string().min(1, "JWT_PUBLIC_KEY is required").transform((val) => val.replace(/\\n/g, "\n")),
  
  ACCESS_TOKEN_EXPIRY: z.string().default("1h"),
  REFRESH_TOKEN_EXPIRY: z.string().default("30d"),
  
  FRONTEND_URL: z.string().url("FRONTEND_URL must be a valid URL"),
    
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),

  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().default('http://localhost:4317'),
  OTEL_SERVICE_NAME: z.string().default('auth-service'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("-Invalid or missing environment variables for auth-service:");
  console.error(JSON.stringify(parsed.error.format(), null, 2));
  process.exit(1);
}

export const config = parsed.data;
export type Config = typeof config;