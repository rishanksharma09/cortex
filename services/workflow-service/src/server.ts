import { app } from './app.js';
import logger from './utils/logger.js';
import { connectKafka, disconnectKafka } from './infrastructure/kafka/kafka.client.js';
import { env } from './config/env.js';

console.log("DEBUG KAFKA_BROKERS:", env.KAFKA_BROKERS);
import { startPipelineConsumer } from './modules/pipeline/pipeline.consumer.js';

const PORT = process.env.PORT || 8003;

const startServer = async () => {
  try {
    await connectKafka();
    await startPipelineConsumer();

    const server = app.listen(PORT, () => {
      logger.info(`Workflow Service running on port ${PORT}`);
    });

    const shutdown = async () => {
      logger.info('Shutting down gracefully...');
      server.close();
      await disconnectKafka();
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

  } catch (error) {
    logger.fatal({ error }, 'Failed to start server');
    process.exit(1);
  }
};

startServer();
