import { producer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';

export const publishToolsCompleted = async (
  jobId: string,
  repoId: string,
  prNumber: number,
  installationId: number
) => {
  const topic = 'engineering.tools.completed';
  const payload = {
    jobId,
    repoId,
    prNumber,
    installationId,
    timestamp: new Date().toISOString(),
  };

  try {
    await producer.send({
      topic,
      messages: [{ value: JSON.stringify(payload) }],
    });
    logger.info({ jobId, topic }, 'Published event to Kafka successfully');
  } catch (error) {
    logger.error({ err: error as Error, jobId, topic }, 'Failed to publish event to Kafka');
    throw error;
  }
};
