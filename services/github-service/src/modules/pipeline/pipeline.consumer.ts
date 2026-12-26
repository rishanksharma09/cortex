import { consumer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import { ReviewCompletedSchema } from './pipeline.schemas.js';
import { PipelineService } from './pipeline.service.js';

export const startPipelineConsumer = async (): Promise<void> => {
  try {
    await consumer.subscribe({
      topics: ['engineering.review.completed'],
      fromBeginning: false,
    });

    await consumer.run({
      eachMessage: async ({ topic, message }) => {
        if (!message.value) return;

        try {
          const rawPayload: unknown = JSON.parse(message.value.toString());

          if (topic === 'engineering.review.completed') {
            const payload = ReviewCompletedSchema.parse(rawPayload);
            await PipelineService.handleReviewCompleted(payload);
          } else {
            logger.warn({ topic }, 'Received message on unhandled topic');
          }
        } catch (error) {
          logger.error({ topic, err: error }, 'Error processing Kafka message in GitHub Service');
        }
      },
    });

    logger.info("GitHub Service pipeline consumer listening on 'engineering.review.completed'");
  } catch (error) {
    logger.error({ err: error }, 'Failed to start GitHub Service pipeline consumer');
    throw error;
  }
};

