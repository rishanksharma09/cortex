import { z } from 'zod';

export const GetJobsQuerySchema = z.object({
  installationId: z.coerce.bigint(),
  repoId: z.coerce.bigint().optional(),
  status: z.enum(['CREATED', 'GATHERING_CONTEXT_COMPLETE', 'TOOLS_COMPLETE', 'COMPLETED', 'FAILED']).optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(50),
});

export const GetJobParamsSchema = z.object({
  id: z.string().uuid(),
});

export type GetJobsQuery = z.infer<typeof GetJobsQuerySchema>;
export type GetJobParams = z.infer<typeof GetJobParamsSchema>;
