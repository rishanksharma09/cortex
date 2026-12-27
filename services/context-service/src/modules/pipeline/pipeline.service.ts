import logger from '../../utils/logger.js';
import { GitHubFetcherService } from '../github-fetcher/fetcher.service.js';
import { BundlerService } from '../bundler/bundler.service.js';
import { MemoryService } from '../memory/memory.service.js';

import { ReviewCreatedPayload } from './pipeline.schemas.js';
import { redis } from '../../infrastructure/redis/redis.client.js';
import { publishContextReady } from './pipeline.publisher.js';
export class PipelineService {
  static async handleReviewCreated(payload: ReviewCreatedPayload) {
    logger.info({ jobId: payload.jobId }, 'Starting context pipeline...');

    try {
      
      logger.info({ prNumber: payload.prNumber, repoFullName: payload.repoFullName }, 'Fetching PR diff...');
      const [rawDiff, prMetadata] = await Promise.all([
        GitHubFetcherService.fetchPullRequestDiff(
          parseInt(payload.installationId),
          payload.repoFullName,
          payload.prNumber
        ),
        GitHubFetcherService.fetchPullRequestMetadata(
          parseInt(payload.installationId),
          payload.repoFullName,
          payload.prNumber
        )
      ]);

      logger.info({ diffLength: rawDiff.length, metadataLength: prMetadata.relatedIssues.length }, 'Successfully fetched PR diff and metadata');

      const preliminaryBundle = await BundlerService.createBundle(rawDiff, prMetadata, {
        jobId: payload.jobId,
        repoFullName: payload.repoFullName,
        prNumber: payload.prNumber
      });

      // Query repository Docs RAG memory (never blocks/fails the pipeline if degraded).
      const memoryBundle = await MemoryService.retrieveMemory({
        repoId: payload.repoId,
        repoFullName: payload.repoFullName,
        prDescription: prMetadata.prDescription,
        changedFiles: preliminaryBundle.files,
        rawDiff,
      });

      const bundle = {
        ...preliminaryBundle,
        memory_bundle: memoryBundle,
      };

      logger.info(
        { jobId: payload.jobId, memoryDocs: memoryBundle.docs.length, memoryDegraded: memoryBundle.degraded },
        'Successfully bundled context'
      );

      const bundleJson = JSON.stringify(bundle);
      const redisKey = `bundle:${payload.jobId}:full`;
      await redis.setex(redisKey, 86400, bundleJson); // 24 hours
      // Also write to context:bundle:${payload.jobId} for backward compatibility
      await redis.setex(`context:bundle:${payload.jobId}`, 86400, bundleJson);
      logger.info({ redisKey }, 'Saved context bundle to Redis');

      await publishContextReady({
        jobId: payload.jobId,
        repoId: payload.repoId,
        repoFullName: payload.repoFullName,
        prNumber: payload.prNumber,
        installationId: parseInt(payload.installationId)
      });
    } catch (error) {
      logger.error({ err: error, jobId: payload.jobId }, 'Pipeline failed');
      throw error;
    }
  }
}