import { z } from 'zod';

export const ReviewCompletedSchema = z.object({
  eventId: z.string().optional(),
  timestamp: z.string().optional(),
  version: z.number().optional(),
  jobId: z.string().uuid(),
  repoId: z.union([z.string(), z.number()]).transform((val) => String(val)).refine(
    (val) => /^\d+$/.test(val),
    { message: 'repoId must be a numeric string' }
  ),
  prNumber: z.number().int().positive(),
  riskScore: z.number().int().min(0).max(100).optional(),
  findingsCount: z.number().int().min(0).optional(),
  reviewRef: z.string().optional(),
});

export type ReviewCompletedEvent = z.infer<typeof ReviewCompletedSchema>;

export const FindingEvidenceSchema = z.object({
  type: z.string().default('EVIDENCE'),
  description: z.string().default(''),
  file: z.string().nullable().optional(),
  line: z.number().int().nullable().optional(),
});

export const ReviewFindingSchema = z.object({
  id: z.string(),
  agent_type: z.string(),
  severity: z.string(),
  confidence: z.number(),
  file: z.string(),
  line: z.number().int().nullable().optional(),
  recommendation: z.string(),
  evidence: z.array(FindingEvidenceSchema).default([]),
});

export const ReviewReportSchema = z.object({
  id: z.string(),
  review_job_id: z.string(),
  risk_score: z.number().int().min(0).max(100),
  summary: z.string(),
  created_at: z.string().optional(),
  findings: z.array(ReviewFindingSchema).default([]),
});

export type ReviewFinding = z.infer<typeof ReviewFindingSchema>;
export type ReviewReport = z.infer<typeof ReviewReportSchema>;

