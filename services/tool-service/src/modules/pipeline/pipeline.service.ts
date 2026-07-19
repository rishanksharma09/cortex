import logger from '../../utils/logger.js';
import { ContextBundleReadyPayload } from './pipeline.schemas.js';
import { redis } from '../../infrastructure/redis/redis.client.js';
import { DownloaderService } from '../downloader/downloader.service.js';
export class ToolPipelineService {
  static async handleContextReady(payload: ContextBundleReadyPayload) {
    try {
      logger.info({ jobId: payload.jobId }, 'Tool Service received context ready event. Starting tool execution...');

      const bundleData = await redis.get(`bundle:${payload.jobId}:full`);
      if (!bundleData) {
        throw new Error(`Context bundle not found in Redis for jobId: ${payload.jobId}`);
      }

      const contextBundle = JSON.parse(bundleData);
      logger.info({ jobId: payload.jobId, fileCount: contextBundle.files.length }, 'Successfully fetched ContextBundle from Redis');
      await DownloaderService.downloadFiles(payload.jobId, payload.repoId, contextBundle.metadata.installationId, payload.prNumber, contextBundle.files);
      logger.info({ jobId: payload.jobId }, 'Tool execution completed successfully!');
    } catch (error) {
      logger.error({ err: error as Error, jobId: payload.jobId }, 'Tool pipeline failed');
      throw error;
    }
  }
}
