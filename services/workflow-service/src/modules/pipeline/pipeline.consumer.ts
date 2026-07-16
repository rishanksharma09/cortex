import { consumer, kafka } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import { PipelineService } from './pipeline.service.js';
import {
  RepositoryConnectedSchema,
  RepositoryIndexedSchema,
  PrOpenedSchema,
  JobStateChangeSchema
} from './pipeline.schemas.js';


export const startPipelineConsumer = async () => {
  try {
    const topics = [
      'engineering.repository.connected',
      'engineering.repository.indexed',
      'engineering.pr.opened',
      'engineering.context.bundle.ready',
      'engineering.tools.completed',
      'engineering.review.completed',
    ];

    // Auto-create topics so the consumer doesn't crash on first boot
    const admin = kafka.admin();
    await admin.connect();
    await admin.createTopics({
      topics: topics.map(t => ({ topic: t }))
    });
    await admin.disconnect();

    // 1. Subscribe to all relevant topics
    await consumer.subscribe({ topics, fromBeginning: false });

     await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          if (!message.value) return;
          
          const rawPayload = JSON.parse(message.value.toString());

          logger.debug({ topic }, 'Received Kafka message');

          switch (topic) {
            case 'engineering.repository.connected': {
              const payload = RepositoryConnectedSchema.parse(rawPayload);
              await PipelineService.handleRepositoryConnected(payload);
              break;
            }
            case 'engineering.repository.indexed': {
              const payload = RepositoryIndexedSchema.parse(rawPayload);
              await PipelineService.handleRepositoryIndexed(payload);
              break;
            }
            case 'engineering.pr.opened': {
              const payload = PrOpenedSchema.parse(rawPayload);
              await PipelineService.handlePrOpened(payload);
              break;
            }
            case 'engineering.context.bundle.ready': {
              const payload = JobStateChangeSchema.parse(rawPayload);
              await PipelineService.handleJobStateChange(payload, 'GATHERING_CONTEXT_COMPLETE');
              break;
            }
            case 'engineering.tools.completed': {
              const payload = JobStateChangeSchema.parse(rawPayload);
              await PipelineService.handleJobStateChange(payload, 'TOOLS_COMPLETE');
              break;
            }
            case 'engineering.review.completed': {
              // Usually the Review payload might have more data (like risk score), but for state changes we just use the base
              const payload = JobStateChangeSchema.parse(rawPayload);
              await PipelineService.handleJobStateChange(payload, 'COMPLETED');
              break;
            }
            default:
              logger.warn({ topic }, 'Received message on unhandled topic');
          }
        } catch (error) {
          logger.error({ topic, error }, 'Error processing Kafka message');
          // In a real production app, we would push this to a Dead Letter Queue (DLQ)
        }
      },
    });

    logger.info('Pipeline Consumer started successfully');
  } catch (error) {
    logger.error({ error }, 'Failed to start Pipeline Consumer');
    throw error;
  }
};
