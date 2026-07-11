import Redis from 'ioredis';
import { config } from '../config/env';
import { logger } from './logger';

export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

redis.on('error', (err) => {
  logger.error({ err }, 'Redis connection error in API Gateway');
});

redis.on('connect', () => {
  logger.info('Connected to Redis in API Gateway');
});
