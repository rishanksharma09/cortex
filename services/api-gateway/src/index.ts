import './utils/tracing';
import app from './app';
import { config } from './config/env';
import { logger } from './utils/logger';

const startServer = () => {
  app.listen(config.port, () => {
    logger.info(`API Gateway is running on port ${config.port} in ${config.env} mode`);
  });
};

startServer();
