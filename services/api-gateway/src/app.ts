import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { logger } from './utils/logger';
import v1Routes from './routes/v1';
import { errorHandler } from './middleware/errorHandler';

const app = express();

app.use(helmet());
app.use(cors());

app.use(express.json());
app.use(express.urlencoded({ extended: true }));


app.use(pinoHttp({ logger }));


app.use('/api/v1', v1Routes);

app.use(errorHandler);

export default app;
