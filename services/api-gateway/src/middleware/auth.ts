import { Request, Response, NextFunction } from 'express';
import { validateTokenAsync } from '../grpc/clients/authClient';
import { logger } from '../utils/logger';

// Extend the Express Request interface to include the user payload
declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        organizationId: string;
      };
    }
  }
}

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    const response = await validateTokenAsync(token);

    if (!response.valid) {
      res.status(401).json({ message: 'Invalid or expired token' });
      return;
    }

    req.user = {
      userId: response.user_id,
      organizationId: response.organization_id,
    };

    return next();
  } catch (error) {
    next(error)
  }
};
