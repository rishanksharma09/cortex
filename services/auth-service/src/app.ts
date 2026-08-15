import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import cors from "cors";
import pinoHttp from "pino-http";
import authRoutes from "./modules/auth/auth.routes";
import { errorHandler } from "./middleware/errorHandler";
import { config } from "./config";
import logger from "./utils/logger";

import { tracingMiddleware } from "./middleware/tracing";
import { metricsMiddleware } from "./middleware/metrics";
import { metricsRegistry } from "./utils/metrics";

const app = express();


app.use(helmet());
app.use(tracingMiddleware);
app.use(metricsMiddleware);

app.use(
  cors({
    origin: config.NODE_ENV === "production" ? false : true,
    credentials: true,
  })
);

app.use(express.json());
app.use(cookieParser());
app.use(
  pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === '/metrics' },
    serializers: {
      req: (req) => ({ method: req.method, url: req.url }),
      res: (res) => ({ status: res.statusCode }),
    },
    customSuccessMessage: (req, res) =>
      `${req.method} ${req.url} ${res.statusCode}`,
    customErrorMessage: (req, res) =>
      `${req.method} ${req.url} ${res.statusCode}`,
  })
);


app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', metricsRegistry.contentType);
    res.end(await metricsRegistry.metrics());
  } catch (err) {
    res.status(500).end(err);
  }
});
app.use("/auth", authRoutes);
app.use(errorHandler);

export default app;
