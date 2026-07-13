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

const app = express();


app.use(helmet());
app.use(tracingMiddleware);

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
app.use("/auth", authRoutes);
app.use(errorHandler);

export default app;
