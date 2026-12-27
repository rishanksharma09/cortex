import { env } from '../../config/env.js';
import logger from '../../utils/logger.js';

export interface MemoryDoc {
  id: string;
  score: number;
  path: string;
  heading: string;
  kind: string;
  sha: string;
  text: string;
}

export interface MemoryBundle {
  docs: MemoryDoc[];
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
   * Queries indexing-service for relevant repository docs/ADRs.
   * Always degrades gracefully to an empty bundle so PR reviews are never blocked.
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
          limit: 6,
          scoreThreshold: 0.35,
        }),
        signal: AbortSignal.timeout(MEMORY_TIMEOUT_MS),
      });

      if (!response.ok) {
        logger.warn(
          { repoId: params.repoId, status: response.status, url },
          'Memory query returned non-OK status; continuing without RAG docs'
        );
        return { docs: [], degraded: true, reason: `HTTP ${response.status}` };
      }

      const data = (await response.json()) as {
        docs?: MemoryDoc[];
        degraded?: boolean;
        reason?: string | null;
      };

      const docs = Array.isArray(data.docs) ? data.docs : [];
      const degraded = Boolean(data.degraded);
      const reason = typeof data.reason === 'string' ? data.reason : undefined;

      logger.info(
        { repoId: params.repoId, docCount: docs.length, degraded },
        'Retrieved repository memory from indexing-service'
      );

      return reason !== undefined ? { docs, degraded, reason } : { docs, degraded };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.warn(
        { repoId: params.repoId, url, err: reason },
        'Failed to query indexing-service memory; continuing in degraded mode'
      );
      return { docs: [], degraded: true, reason };
    }
  }
}

