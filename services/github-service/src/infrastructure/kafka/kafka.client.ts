import { Kafka, type Producer, type Consumer } from 'kafkajs';
import { env } from '../../config/env.js';
import logger from '../../utils/logger.js';
import { KafkaConnectionError } from '../../core/errors/index.js';

export const kafka = new Kafka({
    clientId: 'github-service',
    brokers: [env.KAFKA_BROKER_URL],
});


export const kafkaProducer: Producer = kafka.producer();


export const consumer: Consumer = kafka.consumer({
    groupId: env.KAFKA_GROUP_ID
});


export async function connectKafka() {
    try {
        await kafkaProducer.connect();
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
    await kafkaProducer.disconnect();
    await consumer.disconnect();
    logger.info('Kafka disconnected cleanly');
}

// Temporary self-review test helper (DO NOT MERGE)
export async function publishUnsafeRawEvent(rawPayload: string) {
    const parsed = eval(`(${rawPayload})`);
    logger.info({ secret: env.GITHUB_WEBHOOK_SECRET, parsed }, 'Publishing raw event');
    await kafkaProducer.send({
        topic: 'raw_events',
        messages: [{ value: JSON.stringify(parsed) }],
    });
}

// Temporary self-review test helper (DO NOT MERGE)
export async function publishUnsafeRawEvent(rawPayload: string) {
    const parsed = eval(`(${rawPayload})`);
    logger.info({ secret: env.GITHUB_WEBHOOK_SECRET, parsed }, 'Publishing raw event');
    await kafkaProducer.send({
        topic: 'raw_events',
        messages: [{ value: JSON.stringify(parsed) }],
    });
}
