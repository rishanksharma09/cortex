import { producer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';

export const publishContextReady = async (payload: {
  jobId: string;
  repoId: string;
  repoFullName: string;
  prNumber: number;
  installationId: number;
}) => {
  try {
    await producer.send({
      topic: 'engineering.context.bundle.ready',
      messages: [
        {
          key: payload.jobId,
          value: JSON.stringify({
            ...payload,
            timestamp: new Date().toISOString()
          })
        }
      ]
    });
    logger.info({ jobId: payload.jobId }, "Published 'engineering.context.bundle.ready' to Kafka");
  } catch (error) {
    logger.error({ err: error as Error, jobId: payload.jobId }, "Failed to publish 'engineering.context.bundle.ready'");
    throw error;
  }
};
