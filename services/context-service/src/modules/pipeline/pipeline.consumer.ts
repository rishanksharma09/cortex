import { consumer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';

export const startPipelineConsumer = async () => {
  try {
    await consumer.subscribe({ topics: ['engineering.review.created'], fromBeginning: false });

    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          if (!message.value) return;
          const payload = JSON.parse(message.value.toString());
          logger.info({ topic, payload }, 'Received review created event. Starting context gathering...');
          // TODO: Call PipelineService to fetch and bundle
        } catch (err) {
          logger.error('Error processing Kafka message', err);
        }
      }
    });
  } catch (error) {
    logger.error('Failed to start pipeline consumer', error);
  }
};
