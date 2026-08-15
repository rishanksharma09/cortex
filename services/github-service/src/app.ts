import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';

import { env } from './config/env.js';
import logger from './utils/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { webhookRoutes } from './modules/webhooks/webhooks.routes.js';

export const app = express();

app.use(helmet());

app.use(
  cors({
    origin: env.NODE_ENV === "production" ? false : true,
    credentials: true,
  })
);

app.use(
  (pinoHttp as any)({
    logger,
    autoLogging: { ignore: (req: any) => req.url === '/metrics' },
    serializers: {
      req: (req: any) => ({ method: req.method, url: req.url }),
      res: (res: any) => ({ status: res.statusCode }),
    },
    customSuccessMessage: (req: any, res: any) =>
      `${req.method} ${req.url} ${res.statusCode}`,
    customErrorMessage: (req: any, res: any) =>
      `${req.method} ${req.url} ${res.statusCode}`,
  })
);

// GitHub sends webhooks as JSON, but we MUST have the exact raw bytes 
// to verify the HMAC signature securely. This saves the raw buffer to req.rawBody.
app.use(
  express.json({
    verify: (req: any, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use('/webhooks/github', webhookRoutes);

app.use(errorHandler);