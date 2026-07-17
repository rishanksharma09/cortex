import { prisma } from '../../infrastructure/db/prisma.client.js';
import logger from '../../utils/logger.js';
import { 
  RepositoryConnectedPayload, 
  RepositoryIndexedPayload, 
  PrOpenedPayload, 
  JobStateChangePayload 
} from './pipeline.schemas.js';
import { publishReviewCreated } from './pipeline.publisher.js';
import { JobStatus, IndexingStatus } from '@prisma/client';

export class PipelineService {
 
  static async handleRepositoryConnected(payload: RepositoryConnectedPayload) {
    logger.info({ repoId: payload.repoId.toString() }, 'Processing Repository Connected event');
    
    // Upsert to handle potential duplicates gracefully
    await prisma.repository.upsert({
      where: { id: payload.repoId },
      update: {
        fullName: payload.fullName,
        installationId: payload.installationId,
      },
      create: {
        id: payload.repoId,
        fullName: payload.fullName,
        installationId: payload.installationId,
        indexingStatus: IndexingStatus.PENDING,
      },
    });
  }

  /**
   * Called when the Indexing Service finishes indexing a repo into Neo4j/Qdrant.
   */
  static async handleRepositoryIndexed(payload: RepositoryIndexedPayload) {
    logger.info({ repoId: payload.repoId.toString(), status: payload.status }, 'Processing Repository Indexed event');
    
    await prisma.repository.update({
      where: { id: payload.repoId },
      data: {
        indexingStatus: payload.status as IndexingStatus,
      },
    });
  }

  /**
   * Called when a developer opens a PR on GitHub.
   * This is the entry point for the Code Review!
   */
  static async handlePrOpened(payload: PrOpenedPayload) {
    logger.info({ repoId: payload.repoId.toString(), prNumber: payload.prNumber }, 'Processing PR Opened event');

    const repo = await prisma.repository.findUnique({
      where: { id: payload.repoId }
    });

    if (!repo) {
      logger.warn({ repoId: payload.repoId.toString() }, 'Received PR opened for unknown repository. Ignoring.');
      return;
    }

    // 2. Check if the repository is fully indexed
    // If it's not, we might want to fail the job immediately or queue it. For MVP, we'll create the job 
    // but maybe the Context Service will handle the delay.
    if (repo.indexingStatus !== IndexingStatus.COMPLETED) {
      logger.warn({ repoId: payload.repoId.toString(), status: repo.indexingStatus }, 'Repository is not fully indexed. Proceeding anyway, but Context Service might fail or wait.');
    }

    // 3. Create or update the ReviewJob in the database
    // We use upsert in case a developer force pushes to the same PR very quickly, triggering two events
    const job = await prisma.reviewJob.upsert({
      where: {
        repoId_prNumber: {
          repoId: payload.repoId,
          prNumber: payload.prNumber,
        }
      },
      update: {
        commitSha: payload.commitSha,
        status: JobStatus.CREATED,
        failReason: null, // Clear any previous fail reason
      },
      create: {
        repoId: payload.repoId,
        prNumber: payload.prNumber,
        installationId: payload.installationId,
        commitSha: payload.commitSha,
        status: JobStatus.CREATED,
      }
    });

    await publishReviewCreated({
      jobId: job.id,
      repoId: job.repoId,
      prNumber: job.prNumber,
      installationId: job.installationId,
      repoFullName: repo.fullName,
    });
  }

  /**
   * Generic handler to transition a job's status
   */
  static async handleJobStateChange(payload: JobStateChangePayload, newStatus: JobStatus) {
    logger.info({ jobId: payload.jobId, newStatus }, 'Processing Job State Change');
    
    await prisma.reviewJob.update({
      where: { id: payload.jobId },
      data: { status: newStatus }
    });
  }
}
