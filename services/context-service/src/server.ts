import { app } from './app.js';
import { env } from './config/env.js';
import logger from './utils/logger.js';
import { connectKafka, disconnectKafka } from './infrastructure/kafka/kafka.client.js';
import { startPipelineConsumer } from './modules/pipeline/pipeline.consumer.js';

const startServer = async () => {
  try {
    await connectKafka();
    await startPipelineConsumer();

    const server = app.listen(env.PORT, () => {
      logger.info(`Context Service listening on port ${env.PORT} in ${env.NODE_ENV} mode`);
    });

    const gracefulShutdown = async (signal: string) => {
      logger.info(`${signal} signal received: closing HTTP server`);
      server.close(async () => {
        logger.info('HTTP server closed');
        await disconnectKafka();
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  } catch (error) {
    logger.error({ err: error }, 'Failed to start server');
    process.exit(1);
  }
};

startServer();
