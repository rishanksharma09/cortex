import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { JobsService } from './jobs.service.js';
import { GetJobsQuerySchema, GetJobParamsSchema, GetRepositoriesQuerySchema } from './jobs.schemas.js';

const RepoIdParamsSchema = z.object({
  repoId: z.coerce.bigint(),
});

export class JobsController {
  static async getRepositories(req: Request, res: Response, next: NextFunction) {
    try {
      const query = GetRepositoriesQuerySchema.parse(req.query);
      const data = await JobsService.getRepositories(query);
      res.status(200).json({ data });
    } catch (error) {
      next(error);
    }
  }

  static async getRepositoryById(req: Request, res: Response, next: NextFunction) {
    try {
      const { repoId } = RepoIdParamsSchema.parse(req.params);
      const data = await JobsService.getRepositoryById(repoId);
      res.status(200).json({ data });
    } catch (error) {
      next(error);
    }
  }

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

  static async retryJob(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = GetJobParamsSchema.parse(req.params);
      const job = await JobsService.retryJob(id);
      res.status(202).json({ data: job });
    } catch (error) {
      next(error);
    }
  }
}
