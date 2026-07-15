import { Request, Response, NextFunction } from 'express';
import { JobsService } from './jobs.service.js';
import { GetJobsQuerySchema, GetJobParamsSchema } from './jobs.schemas.js';

export class JobsController {
  static async getJobs(req: Request, res: Response, next: NextFunction) {
    try {
      const query = GetJobsQuerySchema.parse(req.query);
      const result = await JobsService.getJobs(query);
      
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getJobById(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = GetJobParamsSchema.parse(req.params);
      const job = await JobsService.getJobById(id);
      
      res.status(200).json({ data: job });
    } catch (error) {
      next(error);
    }
  }
}
