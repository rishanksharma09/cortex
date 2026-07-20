import { Kafka, Producer, Consumer } from 'kafkajs';
import { env } from '../../config/env.js';
import logger from '../../utils/logger.js';
import { KafkaConnectionError } from '../../core/errors/index.js';

// 1. Initialize the Kafka instance
export const kafka = new Kafka({
  clientId: 'tool-service',
  brokers: env.KAFKA_BROKERS.split(','),
  retry: {
    initialRetryTime: 100,
    retries: 8
  }
});

export const producer: Producer = kafka.producer();
export const consumer: Consumer = kafka.consumer({ groupId: 'tool-service-group' });

export const connectKafka = async () => {
  try {
    logger.info('Attempting to connect to Kafka...');
    await producer.connect();
    logger.info('Kafka Producer connected successfully');
    
    await consumer.connect();
    logger.info('Kafka Consumer connected successfully');

    const admin = kafka.admin();
    await admin.connect();
    await admin.createTopics({
      topics: [
        { topic: 'engineering.tools.completed' },
        { topic: 'engineering.context.bundle.ready' }
      ]
    });
    await admin.disconnect();
    logger.info('Kafka topics auto-created successfully');
  } catch (error) {
    logger.error({ error }, 'Failed to connect to Kafka brokers');
    throw new KafkaConnectionError('Failed to connect to Kafka brokers', error as Error);
  }
};

export const disconnectKafka = async () => {
  try {
    await producer.disconnect();
    await consumer.disconnect();
    logger.info('Disconnected from Kafka');
  } catch (error) {
    logger.error({ error }, 'Error disconnecting from Kafka');
  }
};
