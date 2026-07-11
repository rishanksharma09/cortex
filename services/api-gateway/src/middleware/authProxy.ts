import { config } from '../config/env';
import { logger } from '../utils/logger';
import { createProxyMiddleware } from 'http-proxy-middleware';

export const authProxy = createProxyMiddleware({
  target: config.authServiceHttpUrl,
  changeOrigin: true,
  pathRewrite: {
    '^/api/v1/auth': '/auth' 
  },
  logger: logger as any,
});