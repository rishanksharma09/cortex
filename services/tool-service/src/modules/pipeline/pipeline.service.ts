import logger from '../../utils/logger.js';
import { ContextBundleReadyPayload } from './pipeline.schemas.js';
import { redis } from '../../infrastructure/redis/redis.client.js';
import { DownloaderService } from '../downloader/downloader.service.js';
import { RunnerService } from '../runner/runner.service.js';
import fs from 'fs/promises';
import { publishToolsCompleted } from './pipeline.publisher.js';
export class ToolPipelineService {
  static async handleContextReady(payload: ContextBundleReadyPayload) {
    let tmpDir: string | undefined;
    try {
      logger.info({ jobId: payload.jobId }, 'Tool Service received context ready event. Starting tool execution...');

      const bundleData = await redis.get(`bundle:${payload.jobId}:full`);
      if (!bundleData) {
        throw new Error(`Context bundle not found in Redis for jobId: ${payload.jobId}`);
      }

      const contextBundle = JSON.parse(bundleData);
      logger.info({ jobId: payload.jobId, fileCount: contextBundle.files.length }, 'Successfully fetched ContextBundle from Redis');
      tmpDir = await DownloaderService.downloadFiles(payload.jobId, payload.repoId, payload.installationId.toString(), payload.prNumber, contextBundle.files);

      logger.info({ jobId: payload.jobId }, 'Tool execution completed successfully!');

      const semgrepOutput = await RunnerService.runSemgrep(tmpDir);

      await redis.setex(`tools:results:${payload.jobId}`, 86400, JSON.stringify(semgrepOutput));

      await publishToolsCompleted(payload.jobId, payload.repoId, payload.prNumber, payload.installationId);
      logger.info({ jobId: payload.jobId }, 'Tool Service pipeline fully completed!');


    } catch (error) {
      logger.error({ err: error as Error, jobId: payload.jobId }, 'Tool pipeline failed');
      throw error;
    }
    finally {
      if (tmpDir) {
        try {
          await fs.rm(tmpDir, { recursive: true, force: true });
          logger.info({ tmpDir }, 'Cleaned up temporary directory');
        } catch (cleanupError) {
          logger.error({ err: cleanupError, tmpDir }, 'Failed to clean up tmp directory');
        }
      }
    }
  }
}
