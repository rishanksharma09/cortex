import { Kafka, type Producer, type Consumer } from 'kafkajs';
import { env } from '../../config/env.js';
import logger from '../../utils/logger.js';
import { KafkaConnectionError } from '../../core/errors/index.js';

export const kafka = new Kafka({
    clientId: 'github-service',
    brokers: [env.KAFKA_BROKER_URL],
});


export const producer: Producer = kafka.producer();


export const consumer: Consumer = kafka.consumer({
    groupId: env.KAFKA_GROUP_ID
});


export async function connectKafka() {
    try {
        await producer.connect();
        logger.info(' Kafka Producer connected successfully');

        await consumer.connect();
        logger.info(' Kafka Consumer connected successfully');

        const admin = kafka.admin();
        await admin.connect();
        await admin.createTopics({
            topics: [
                { topic: 'engineering.pr.opened' },
                { topic: 'engineering.pr.merged' },
                { topic: 'engineering.installation.created' },
                { topic: 'engineering.repository.connected' },
                { topic: 'engineering.review.completed' },
                { topic: 'engineering.review.published' },
                { topic: 'engineering.feedback.received' }
            ]
        });
        await admin.disconnect();
        logger.info(' Kafka topics auto-created successfully');
    } catch (error) {
        throw new KafkaConnectionError("Failed to connect to Kafka Broker", error);
    }
}


export async function disconnectKafka() {
    await producer.disconnect();
    await consumer.disconnect();
    logger.info('Kafka disconnected cleanly');
}
