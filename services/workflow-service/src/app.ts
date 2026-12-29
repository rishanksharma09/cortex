import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import logger from './utils/logger.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(pinoHttp({ 
  logger,
  autoLogging: { ignore: (req: any) => req.url === '/metrics' },
  serializers: {
    req: (req) => ({ method: req.method, url: req.url }),
    res: (res) => ({ statusCode: res.statusCode }),
  }
}) as any);

app.get('/health', (req, res) => {
  res.status(200).send({ status: 'OK', service: 'workflow-service' });
});

import jobsRouter from './modules/jobs/jobs.routes.js';
import { JobsController } from './modules/jobs/jobs.controller.js';

app.use('/api/v1/jobs', jobsRouter);
app.get('/api/v1/repositories', JobsController.getRepositories);
app.get('/api/v1/repositories/:repoId', JobsController.getRepositoryById);

// Global Error Handler must be the last middleware
app.use(errorHandler);

export { app };
