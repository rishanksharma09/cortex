import { consumer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import { ContextBundleReadySchema } from './pipeline.schemas.js';
import { ToolPipelineService } from './pipeline.service.js';
import { DownloaderService } from '../downloader/downloader.service.js';

export const startPipelineConsumer = async () => {
  try {
    await consumer.connect();
    await consumer.subscribe({ topic: 'engineering.context.bundle.ready', fromBeginning: true });

    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        if (!message.value) return;

        try {
          const payloadString = message.value.toString();
          const rawPayload = JSON.parse(payloadString);

          const validatedPayload = ContextBundleReadySchema.parse(rawPayload);

          logger.info({ jobId: validatedPayload.jobId }, "Consumed 'engineering.context.bundle.ready' event");
          
          await ToolPipelineService.handleContextReady(validatedPayload);
        } catch (err) {
          logger.error({ err: err as Error, messageValue: message.value.toString() }, 'Failed to process Kafka message in Tool Service');
        }
      },
    });

    logger.info("Kafka consumer for Tool Service listening on 'engineering.context.bundle.ready'...");
  } catch (error) {
    logger.error({ err: error as Error }, "Failed to start Kafka consumer for Tool Service");
    throw error;
  }
};
