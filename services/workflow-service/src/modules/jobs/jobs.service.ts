import { JobsRepository } from './jobs.repository.js';
import { GetJobsQuery } from './jobs.schemas.js';
import { JobNotFoundError } from '../../core/errors/index.js';

export class JobsService {
  static async getJobs(query: GetJobsQuery) {
    return await JobsRepository.findJobs(query);
  }

  static async getJobById(id: string) {
    const job = await JobsRepository.findJobById(id);
    if (!job) {
      throw new JobNotFoundError(`ReviewJob with ID ${id} not found`);
    }
    return job;
  }
}
