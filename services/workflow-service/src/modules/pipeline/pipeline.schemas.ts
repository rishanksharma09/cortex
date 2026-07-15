
import { z } from 'zod';

export const RepositoryConnectedSchema = z.object({
  repoId: z.coerce.bigint(),
  installationId: z.coerce.bigint(),
  orgId: z.string().optional(),
  fullName: z.string(),
});

export const RepositoryIndexedSchema = z.object({
  repoId: z.coerce.bigint(),
  status: z.enum(['COMPLETED', 'FAILED']),
  lastIndexedSha: z.string().optional(),
});

export const PrOpenedSchema = z.object({
  repoId: z.coerce.bigint(),
  installationId: z.coerce.bigint(),
  prNumber: z.number(),
  commitSha: z.string(),
});

export const JobStateChangeSchema = z.object({
  jobId: z.string().uuid(),
  repoId: z.coerce.bigint(),
  prNumber: z.number(),
});

export type RepositoryConnectedPayload = z.infer<typeof RepositoryConnectedSchema>;
export type RepositoryIndexedPayload = z.infer<typeof RepositoryIndexedSchema>;
export type PrOpenedPayload = z.infer<typeof PrOpenedSchema>;
export type JobStateChangePayload = z.infer<typeof JobStateChangeSchema>;
