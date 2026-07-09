import { Request, Response, NextFunction } from "express";
import { AppError } from "../errors";
import { ZodError } from "zod";
import logger from "../utils/logger";

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): Response => {
  // 1. Handle our Custom App Errors
  if (err instanceof AppError) {
    logger.warn({ err, path: req.path }, `Client error: ${err.message}`);
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.errorCode,
        message: err.message,
        details: err.details,
      },
    });
  }

  // 2. Handle Zod Validation Errors
  if (err instanceof ZodError) {
    logger.warn({ err: err.errors, path: req.path }, "Input validation failed");
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid input data",
        details: err.errors,
      },
    });
  }

  // 3. Handle JSON Parsing Errors (e.g. malformed JSON body)
  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    logger.warn({ err, path: req.path }, "Malformed JSON payload received");
    return res.status(400).json({
      success: false,
      error: {
        code: "BAD_REQUEST",
        message: "Invalid JSON payload",
      },
    });
  }

  // 4. Default Fallback: Unknown/Unhandled Internal Errors (500)
  logger.error({ err }, "Unhandled server exception");

  const isProduction = process.env.NODE_ENV === "production";

  return res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
      details: isProduction ? null : err.stack || err.message,
    },
  });
};