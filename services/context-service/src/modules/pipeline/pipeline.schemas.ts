import { z } from 'zod';

export const ReviewCreatedSchema = z.object({
  jobId: z.string().uuid(),
  repoId: z.string(),
  prNumber: z.number(),
  installationId: z.string(),
  repoFullName: z.string(),
  timestamp: z.string().datetime()
});

export type ReviewCreatedPayload = z.infer<typeof ReviewCreatedSchema>;
