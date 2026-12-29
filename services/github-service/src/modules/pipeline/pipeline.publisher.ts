import crypto from 'crypto';
import { producer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import { KafkaPublishError } from '../../core/errors/index.js';

export interface ReviewPublishedPayload {
  jobId: string;
  repoId: string;
  prNumber: number;
  githubReviewId: number;
  riskScore: number;
  findingsCount: number;
}

export interface PrMergedPayload {
  repoId: string;
  repoFullName: string;
  prNumber: number;
  mergedSha: string;
  installationId?: string;
  prTitle?: string;
  prBody?: string;
  author?: string;
  baseBranch?: string;
  headBranch?: string;
}

export class PipelinePublisher {
  static async publishReviewPublished(data: ReviewPublishedPayload): Promise<void> {
    const topic = 'engineering.review.published';
    const message = {
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      version: 1,
      jobId: data.jobId,
      repoId: data.repoId,
      prNumber: data.prNumber,
      githubReviewId: data.githubReviewId,
      riskScore: data.riskScore,
      findingsCount: data.findingsCount,
    };

    try {
      await producer.send({
        topic,
        messages: [
          {
            key: data.repoId,
            value: JSON.stringify(message),
          },
        ],
      });
      logger.info(
        { jobId: data.jobId, repoId: data.repoId, prNumber: data.prNumber, githubReviewId: data.githubReviewId },
        "Published 'engineering.review.published' event"
      );
    } catch (error) {
      throw new KafkaPublishError(`Failed to publish '${topic}' event`, error);
    }
  }

  static async publishPrMerged(data: PrMergedPayload): Promise<void> {
    const topic = 'engineering.pr.merged';
    const message = {
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      version: 1,
      repoId: data.repoId,
      repoFullName: data.repoFullName,
      prNumber: data.prNumber,
      mergedSha: data.mergedSha,
      ...(data.installationId !== undefined ? { installationId: data.installationId } : {}),
      ...(data.prTitle !== undefined ? { prTitle: data.prTitle } : {}),
      ...(data.prBody !== undefined ? { prBody: data.prBody } : {}),
      ...(data.author !== undefined ? { author: data.author } : {}),
      ...(data.baseBranch !== undefined ? { baseBranch: data.baseBranch } : {}),
      ...(data.headBranch !== undefined ? { headBranch: data.headBranch } : {}),
    };

    try {
      await producer.send({
        topic,
        messages: [
          {
            key: data.repoId,
            value: JSON.stringify(message),
          },
        ],
      });
      logger.info(
        { repoId: data.repoId, prNumber: data.prNumber, mergedSha: data.mergedSha },
        "Published 'engineering.pr.merged' event"
      );
    } catch (error) {
      throw new KafkaPublishError(`Failed to publish '${topic}' event`, error);
    }
  }
}

