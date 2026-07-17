import logger from '../../utils/logger.js';
import { producer } from '../../infrastructure/kafka/kafka.client.js';

export const publishContextReady = async (payload: { jobId: string; repoId: string; prNumber: number }) => {
  try {
    await producer.send({
      topic: 'engineering.context.bundle.ready',
      messages: [
        {
          key: payload.repoId, // Group by repo
          value: JSON.stringify({
            jobId: payload.jobId,
            repoId: payload.repoId,
            prNumber: payload.prNumber,
            timestamp: new Date().toISOString(),
          }),
        },
      ],
    });
    logger.info({ jobId: payload.jobId }, 'Published Context Bundle Ready event');
  } catch (error) {
    logger.error({ error, jobId: payload.jobId }, 'Failed to publish Context Bundle Ready event');
    throw error;
  }
};
