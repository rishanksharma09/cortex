import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redis } from '../utils/redis';
import { Request } from 'express';

// Rate limiter for unauthenticated requests (e.g., login/callback). Limits based on IP.
export const globalRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // Limit each IP to 30 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(args[0], ...args.slice(1)) as any,
    prefix: 'ratelimit:global:',
  }),   
  message: { message: 'Too many requests from this IP, please try again after a minute.' },
});

// Rate limiter for authenticated requests. Limits based on the organization ID.
export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // Limit each Organization to 100 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    // If the request went through requireAuth, it will have an organizationId
    if (req.user && req.user.organizationId) {
      return req.user.organizationId;
    }
    // Fallback to IP if somehow used on an unauthenticated route
    return req.ip || 'unknown';
  },
  store: new RedisStore({
    sendCommand: (...args: string[]) => redis.call(args[0], ...args.slice(1)) as any,
    prefix: 'ratelimit:org:',
  }),
  message: { message: 'Too many requests from your organization, please try again after a minute.' },
});
