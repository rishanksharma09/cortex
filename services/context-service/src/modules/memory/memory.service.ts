import { env } from '../../config/env.js';
import logger from '../../utils/logger.js';
import type { ImpactedFileCode } from '../github-fetcher/fetcher.service.js';

export interface MemoryDoc {
  id: string;
  score: number;
  path: string;
  heading: string;
  kind: string;
  sha: string;
  text: string;
}

export interface GraphContext {
  impactedFiles: string[];
  totalImpactedCount: number;
  dependencies: string[];
  relatedTests: string[];
  degraded: boolean;
  reason?: string;
}

export interface PrSummary {
  id: string;
  score: number;
  prNumber: number;
  title: string;
  author: string;
  mergedSha: string;
  files: string[];
  summary: string;
}

export interface MemoryBundle {
  docs: MemoryDoc[];
  pr_summaries?: PrSummary[];
  graph?: GraphContext;
  impacted_files_code?: ImpactedFileCode[];
  degraded: boolean;
  reason?: string;
}

export interface RetrieveMemoryParams {
  repoId: string;
  repoFullName: string;
  prDescription: string;
  changedFiles: string[];
  rawDiff: string;
}

const MEMORY_TIMEOUT_MS = 8_000;
const MAX_QUERY_CHARS = 6_000;
const MAX_DIFF_SNIPPET_CHARS = 3_500;
const MAX_DESCRIPTION_CHARS = 1_000;

function emptyGraph(degraded: boolean, reason?: string): GraphContext {
  return {
    impactedFiles: [],
    totalImpactedCount: 0,
    dependencies: [],
    relatedTests: [],
    degraded,
    ...(reason !== undefined ? { reason } : {}),
  };
}

function buildQueryText(params: RetrieveMemoryParams): string {
  const parts: string[] = [`Repository: ${params.repoFullName}`];

  if (params.changedFiles.length > 0) {
    parts.push(`Changed files: ${params.changedFiles.slice(0, 30).join(', ')}`);
  }

  const trimmedDesc = params.prDescription.trim();
  if (trimmedDesc.length > 0) {
    parts.push(`PR description:\n${trimmedDesc.slice(0, MAX_DESCRIPTION_CHARS)}`);
  }

  const trimmedDiff = params.rawDiff.trim();
  if (trimmedDiff.length > 0) {
    parts.push(`Diff excerpt:\n${trimmedDiff.slice(0, MAX_DIFF_SNIPPET_CHARS)}`);
  }

  return parts.join('\n\n').slice(0, MAX_QUERY_CHARS);
}

export class MemoryService {
  /**
   * Queries indexing-service for relevant repository docs/ADRs (Qdrant) and
   * AST dependency graph blast radius (Neo4j). Always degrades gracefully.
   */
  static async retrieveMemory(params: RetrieveMemoryParams): Promise<MemoryBundle> {
    const queryText = buildQueryText(params);
    const baseUrl = env.INDEXING_SERVICE_URL.replace(/\/+$/, '');
    const url = `${baseUrl}/memory/query`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          repoId: String(params.repoId),
          queryText,
          changedFiles: params.changedFiles,
          limit: 6,
          prLimit: 3,
          graphLimit: 25,
          scoreThreshold: 0.35,
        }),
        signal: AbortSignal.timeout(MEMORY_TIMEOUT_MS),
      });

      if (!response.ok) {
        logger.warn(
          { repoId: params.repoId, status: response.status, url },
          'Memory query returned non-OK status; continuing without RAG memory'
        );
        return {
          docs: [],
          graph: emptyGraph(true, `HTTP ${response.status}`),
          degraded: true,
          reason: `HTTP ${response.status}`,
        };
      }

      const data = (await response.json()) as {
        docs?: MemoryDoc[];
        prSummaries?: PrSummary[];
        graph?: Partial<GraphContext>;
        degraded?: boolean;
        reason?: string | null;
      };

      const docs = Array.isArray(data.docs) ? data.docs : [];
      const prSummaries = Array.isArray(data.prSummaries) ? data.prSummaries : [];
      const rawGraph = data.graph;
      const graph: GraphContext = rawGraph
        ? {
            impactedFiles: Array.isArray(rawGraph.impactedFiles) ? rawGraph.impactedFiles : [],
            totalImpactedCount: typeof rawGraph.totalImpactedCount === 'number' ? rawGraph.totalImpactedCount : 0,
            dependencies: Array.isArray(rawGraph.dependencies) ? rawGraph.dependencies : [],
            relatedTests: Array.isArray(rawGraph.relatedTests) ? rawGraph.relatedTests : [],
            degraded: Boolean(rawGraph.degraded),
            ...(typeof rawGraph.reason === 'string' ? { reason: rawGraph.reason } : {}),
          }
        : emptyGraph(false);

      const degraded = Boolean(data.degraded);
      const reason = typeof data.reason === 'string' ? data.reason : undefined;

      logger.info(
        {
          repoId: params.repoId,
          docCount: docs.length,
          prSummaryCount: prSummaries.length,
          impactedFiles: graph.impactedFiles.length,
          dependencies: graph.dependencies.length,
          relatedTests: graph.relatedTests.length,
          docsDegraded: degraded,
          graphDegraded: graph.degraded,
        },
        'Retrieved repository memory from indexing-service'
      );

      return reason !== undefined
        ? { docs, pr_summaries: prSummaries, graph, degraded, reason }
        : { docs, pr_summaries: prSummaries, graph, degraded };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.warn(
        { repoId: params.repoId, url, err: reason },
        'Failed to query indexing-service memory; continuing in degraded mode'
      );
      return {
        docs: [],
        graph: emptyGraph(true, reason),
        degraded: true,
        reason,
      };
    }
  }
}
