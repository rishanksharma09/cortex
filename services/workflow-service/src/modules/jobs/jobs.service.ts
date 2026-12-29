import { JobsRepository } from './jobs.repository.js';
import { GetJobsQuery, GetRepositoriesQuery } from './jobs.schemas.js';
import { JobNotFoundError } from '../../core/errors/index.js';
import { publishReviewCreated } from '../pipeline/pipeline.publisher.js';

export class JobsService {
  static async getRepositories(query: GetRepositoriesQuery) {
    return await JobsRepository.findRepositories(query);
  }

  static async getRepositoryById(repoId: bigint) {
    const repo = await JobsRepository.findRepositoryById(repoId);
    if (!repo) {
      throw new JobNotFoundError(`Repository with ID ${repoId.toString()} not found`);
    }
    return repo;
  }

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

  static async retryJob(id: string) {
    const existing = await JobsRepository.findJobById(id);
    if (!existing) {
      throw new JobNotFoundError(`ReviewJob with ID ${id} not found`);
    }

    const updated = await JobsRepository.resetJobForRetry(id);
    await publishReviewCreated({
      jobId: updated.id,
      repoId: BigInt(updated.repoId),
      prNumber: updated.prNumber,
      installationId: BigInt(updated.installationId),
      repoFullName: updated.repository.fullName,
    });

    return updated;
  }
}
