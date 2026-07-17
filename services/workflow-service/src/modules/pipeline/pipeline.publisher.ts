import logger from '../../utils/logger.js';
import { producer } from '../../infrastructure/kafka/kafka.client.js';


export const publishReviewCreated = async (payload: { jobId: string; repoId: bigint; prNumber: number; installationId: bigint; repoFullName: string }) => {
  try {
    await producer.send({
      topic: 'engineering.review.created',
      messages: [
        {
          key: payload.repoId.toString(), // Group by repo to maintain order
          value: JSON.stringify({
            jobId: payload.jobId,
            repoId: payload.repoId.toString(),
            prNumber: payload.prNumber,
            installationId: payload.installationId.toString(),
            repoFullName: payload.repoFullName,
            timestamp: new Date().toISOString(),
          }),
        },
      ],
    });
    logger.info({ jobId: payload.jobId, topic: 'engineering.review.created' }, 'Published Review Created event');
  } catch (error) {
    logger.error({ error, jobId: payload.jobId }, 'Failed to publish Review Created event');
    throw error;
  }
};
