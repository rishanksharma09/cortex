import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { logger } from './utils/logger';
import v1Routes from './routes/v1';
import { errorHandler } from './middleware/errorHandler';
import { globalRateLimiter } from './middleware/rateLimiter';
import { tracingMiddleware } from './middleware/tracing';

const app = express();

app.use(helmet());
app.use(cors());


app.use(globalRateLimiter);
app.use(tracingMiddleware);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));


app.use(pinoHttp({ 
  logger,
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
