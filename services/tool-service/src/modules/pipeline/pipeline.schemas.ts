import { z } from 'zod';

export const ContextBundleReadySchema = z.object({
  jobId: z.string().uuid(),
  repoId: z.string(),
  prNumber: z.number().int().positive(),
  installationId: z.number().int().positive(),
  timestamp: z.string().datetime().optional()
});

export type ContextBundleReadyPayload = z.infer<typeof ContextBundleReadySchema>;
