import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { logger } from './utils/logger';
import v1Routes from './routes/v1';
import { errorHandler } from './middleware/errorHandler';
import { globalRateLimiter } from './middleware/rateLimiter';
import { tracingMiddleware } from './middleware/tracing';
import { metricsMiddleware } from './middleware/metrics';
import { metricsRegistry } from './utils/metrics';
import { webhookProxy } from './middleware/webhookProxy';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);

app.use(tracingMiddleware);
app.use(metricsMiddleware);

app.use('/webhooks/github', webhookProxy);

app.get('/api/v1/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'api-gateway', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', metricsRegistry.contentType);
    res.end(await metricsRegistry.metrics());
  } catch (err) {
    res.status(500).end(err);
  }
});

app.use(globalRateLimiter);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));


app.use(pinoHttp({ 
  logger,
  autoLogging: { ignore: (req) => req.url === '/metrics' },
  serializers: {
    req: (req) => ({ method: req.method, url: req.url }),
    res: (res) => ({ status: res.statusCode }),
  },
  customSuccessMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
  customErrorMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
}));


app.use('/api/v1', v1Routes);

app.use(errorHandler);

export default app;
