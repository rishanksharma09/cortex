import { Request, Response, NextFunction } from 'express';
import { trace, context } from '@opentelemetry/api';
import { logger } from '../utils/logger';

export const tracingMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const currentSpan = trace.getSpan(context.active());
  
  if (currentSpan) {
    const spanContext = currentSpan.spanContext();
    const traceId = spanContext.traceId;

    res.setHeader('X-Trace-Id', traceId);

    // @ts-ignore
    req.log = logger.child({ trace_id: traceId });
  }

  next();
};
