import { app } from './app.js';
import { env } from './config/env.js';
import logger from './utils/logger.js';
import { connectKafka, disconnectKafka } from './infrastructure/kafka/kafka.client.js';

async function startServer() {
  try {
    await connectKafka();

    // 2. Start the Express server
    const server = app.listen(env.PORT, () => {
      logger.info(`🚀 GitHub Service is running on port ${env.PORT} in ${env.NODE_ENV} mode`);
    });

    // 3. Graceful shutdown handler
    const shutdown = async () => {
      logger.info('Shutting down server gracefully...');
      server.close();
      await disconnectKafka();
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

  } catch (error) {
    logger.error({ err: error }, '💥 Failed to start server');
    process.exit(1);
  }
}

startServer();
