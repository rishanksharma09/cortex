import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('8000').transform((val) => parseInt(val, 10)),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  AUTH_SERVICE_GRPC_URL: z.string().default('localhost:9001'),
  AUTH_SERVICE_HTTP_URL: z.string().url().default('http://localhost:8001'),
  WORKFLOW_SERVICE_GRPC_URL: z.string().default('localhost:50052'),
  WORKFLOW_SERVICE_HTTP_URL: z.string().url().default('http://localhost:8003'),
  CONTEXT_SERVICE_HTTP_URL: z.string().url().default('http://localhost:8004'),
  TOOL_SERVICE_HTTP_URL: z.string().url().default('http://localhost:8005'),
  INDEXING_SERVICE_URL: z.string().url().default('http://localhost:8006'),
  AI_REVIEW_SERVICE_URL: z.string().url().default('http://localhost:8007'),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().default('http://localhost:4317'),
  OTEL_SERVICE_NAME: z.string().default('api-gateway'),
  GITHUB_SERVICE_HTTP_URL: z.string().url().default('http://localhost:8002'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables:', parsedEnv.error.format());
  process.exit(1);
}

export const config = {
  port: parsedEnv.data.PORT,
  env: parsedEnv.data.NODE_ENV,
  redisUrl: parsedEnv.data.REDIS_URL,
  authServiceGrpcUrl: parsedEnv.data.AUTH_SERVICE_GRPC_URL,
  authServiceHttpUrl: parsedEnv.data.AUTH_SERVICE_HTTP_URL,
  workflowServiceGrpcUrl: parsedEnv.data.WORKFLOW_SERVICE_GRPC_URL,
  workflowServiceHttpUrl: parsedEnv.data.WORKFLOW_SERVICE_HTTP_URL,
  contextServiceHttpUrl: parsedEnv.data.CONTEXT_SERVICE_HTTP_URL,
  toolServiceHttpUrl: parsedEnv.data.TOOL_SERVICE_HTTP_URL,
  indexingServiceUrl: parsedEnv.data.INDEXING_SERVICE_URL,
  aiReviewServiceUrl: parsedEnv.data.AI_REVIEW_SERVICE_URL,
  frontendUrl: parsedEnv.data.FRONTEND_URL,
  otelExporterOtlpEndpoint: parsedEnv.data.OTEL_EXPORTER_OTLP_ENDPOINT,
  otelServiceName: parsedEnv.data.OTEL_SERVICE_NAME,
  githubServiceHttpUrl: parsedEnv.data.GITHUB_SERVICE_HTTP_URL,
};
