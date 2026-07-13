import { Request, Response, NextFunction } from 'express';
import { httpRequestDurationMicroseconds } from '../utils/metrics';

export const metricsMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const end = httpRequestDurationMicroseconds.startTimer();
  
  // Wait for response to finish
  res.on('finish', () => {
    // We replace path parameters with general routes to avoid exploding cardinality,
    // e.g., /api/v1/repos/123 -> /api/v1/repos/:id
    // For simplicity here, we use req.route?.path if available, or req.path
    const route = req.route ? req.baseUrl + req.route.path : req.path;
    
    end({
      method: req.method,
      route: route,
      status_code: res.statusCode,
    });
  });

  next();
};
