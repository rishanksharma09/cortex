import { config } from '../config/env';
import { logger } from '../utils/logger';
import { createProxyMiddleware } from 'http-proxy-middleware';

export const webhookProxy = createProxyMiddleware({
  target: config.githubServiceHttpUrl,
  changeOrigin: true,
  pathRewrite: (path, req) => (req as any).originalUrl,
  // Pass the exact path to github-service
  logger: logger as any,
});
