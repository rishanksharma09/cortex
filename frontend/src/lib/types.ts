export interface UserProfile {
  user_id: string;
  github_id: string;
  email: string;
  organization_id: string;
}

export type IndexingStatus = 'PENDING' | 'INDEXING' | 'COMPLETED' | 'FAILED';

export type JobStatus =
  | 'CREATED'
  | 'GATHERING_CONTEXT_COMPLETE'
  | 'TOOLS_COMPLETE'
  | 'COMPLETED'
  | 'FAILED';

export type FeedbackAction = 'ACCEPTED' | 'REJECTED' | 'MODIFIED' | 'IGNORED';

export interface RepositoryItem {
  id: string;
  fullName: string;
  installationId: string;
  indexingStatus: IndexingStatus;
  totalReviews: number;
  latestJob?: {
    id: string;
    prNumber: number;
    status: JobStatus;
    startedAt: string;
    updatedAt: string;
  } | null;
}

export interface ReviewJob {
  id: string;
  prNumber: number;
  commitSha: string;
  repoId: string;
  installationId: string;
  status: JobStatus;
  failReason: string | null;
  startedAt: string;
  updatedAt: string;
  repository: {
    id: string;
    fullName: string;
    installationId: string;
    indexingStatus: IndexingStatus;
  };
}

export interface PaginatedJobs {
  data: ReviewJob[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface FindingEvidence {
  type: string;
  description: string;
  file?: string | null;
  line?: number | null;
}

export interface ReviewFinding {
  id: string;
  agent_type: string;
  severity: string;
  confidence: number;
  file: string;
  line: number | null;
  recommendation: string;
  evidence: FindingEvidence[];
}

export interface AgentExecution {
  agent_type: string;
  model: string;
  provider: string;
  tokens_input: number;
  tokens_output: number;
  latency_ms: number;
  status: string;
}

export interface ReviewReport {
  id: string;
  review_job_id: string;
  risk_score: number;
  summary: string;
  created_at: string;
  findings: ReviewFinding[];
  agent_executions: AgentExecution[];
}

export interface IndexResult {
  repoId: string;
  fullName: string;
  status: 'COMPLETED' | 'FAILED';
  lastIndexedSha?: string | null;
  filesProcessed: number;
  chunksIndexed: number;
  staleDeleted: number;
  codeFilesIndexed: number;
  importEdgesIndexed: number;
  staleFilesDeleted: number;
  graphDegraded: boolean;
  graphError?: string | null;
  error?: string | null;
}

export interface MemoryDocResult {
  id: string;
  score: number;
  path: string;
  heading: string;
  kind: string;
  sha: string;
  text: string;
}

export interface PrSummaryResult {
  id: string;
  score: number;
  prNumber: number;
  title: string;
  author: string;
  mergedSha: string;
  files: string[];
  summary: string;
}

export interface GraphContext {
  impactedFiles: string[];
  totalImpactedCount: number;
  dependencies: string[];
  relatedTests: string[];
  degraded: boolean;
  reason?: string | null;
}

export interface MemoryQueryResponse {
  repoId: string;
  docs: MemoryDocResult[];
  prSummaries: PrSummaryResult[];
  graph: GraphContext;
  degraded: boolean;
  reason?: string | null;
}

export interface ServiceHealth {
  name: string;
  status: 'up' | 'degraded' | 'down';
  httpStatus: number | null;
  latencyMs: number;
  details: Record<string, unknown> | null;
}

