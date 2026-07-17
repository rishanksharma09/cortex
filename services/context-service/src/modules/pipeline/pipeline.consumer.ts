import { consumer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import { PipelineService } from './pipeline.service.js';
import { ReviewCreatedSchema } from './pipeline.schemas.js';

export const startPipelineConsumer = async () => {
  try {
    await consumer.subscribe({ topics: ['engineering.review.created'], fromBeginning: false });

    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          if (!message.value) return;
          
          const rawPayload = JSON.parse(message.value.toString());
          const payload = ReviewCreatedSchema.parse(rawPayload);
          
          logger.info({ topic, jobId: payload.jobId }, 'Received review created event. Starting context gathering...');
          
          await PipelineService.handleReviewCreated(payload);
          
        } catch (err) {
          logger.error({ err: err as Error }, 'Error processing Kafka message');
        }
      }
    });
  } catch (error) {
    logger.error({ err: error as Error}, 'Failed to start pipeline consumer');
  }
};
