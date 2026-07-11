import { NextFunction, Request, Response } from 'express';
import { ZodError, z } from 'zod';

export const validateRequest = (schema: z.ZodObject<any>) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      return next();
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({
          status: 'error',
          message: 'Validation failed',
          errors: error.flatten(),
        });
        return;
      }
      return next(error);
    }
  };
};
