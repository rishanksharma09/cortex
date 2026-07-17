import logger from '../../utils/logger.js';
import { GitHubFetcherService } from '../github-fetcher/fetcher.service.js';
import { BundlerService } from '../bundler/bundler.service.js';

import { ReviewCreatedPayload } from './pipeline.schemas.js';

export class PipelineService {
  static async handleReviewCreated(payload: ReviewCreatedPayload) {
    logger.info({ jobId: payload.jobId }, 'Starting context pipeline...');

    try {
      
      logger.info({ prNumber: payload.prNumber, repoFullName: payload.repoFullName }, 'Fetching PR diff...');
      const rawDiff = await GitHubFetcherService.fetchPullRequestDiff(
        parseInt(payload.installationId),
        payload.repoFullName,
        payload.prNumber
      );

      logger.info({ diffLength: rawDiff.length }, 'Successfully fetched PR diff');

      
      const bundle = await BundlerService.createBundle(rawDiff, {
        jobId: payload.jobId,
        repoFullName: payload.repoFullName,
        prNumber: payload.prNumber
      });

      logger.info({ jobId: payload.jobId }, 'Successfully bundled context');

      // 3. TODO: Save to Redis and Publish event back to Kafka
      // e.g. await redis.set(`bundle:${payload.jobId}`, JSON.stringify(bundle));
      // await PipelinePublisher.publishContextReady(...)
      
    } catch (error) {
      logger.error({ err: error, jobId: payload.jobId }, 'Pipeline failed');
      throw error;
    }
  }
}