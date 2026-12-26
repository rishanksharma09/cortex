import { env } from '../../config/env.js';
import logger from '../../utils/logger.js';
import { PullRequestsRepository } from '../pull-requests/pull-requests.repository.js';
import { GithubService } from '../github-api/github.service.js';
import { PipelinePublisher } from './pipeline.publisher.js';
import {
  ReviewReportSchema,
  type ReviewCompletedEvent,
  type ReviewReport,
} from './pipeline.schemas.js';

const FETCH_TIMEOUT_MS = 15_000;

export class PipelineService {
  private static async fetchReviewReport(jobId: string): Promise<ReviewReport | null> {
    const baseUrl = env.AI_REVIEW_SERVICE_URL.replace(/\/+$/, '');
    const url = `${baseUrl}/reviews/${encodeURIComponent(jobId)}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status === 404) {
      logger.warn({ jobId, url }, 'Review report not found in ai-review-service');
      return null;
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `Failed to fetch review report from ai-review-service (${response.status}): ${errorText}`
      );
    }

    const rawBody: unknown = await response.json();
    return ReviewReportSchema.parse(rawBody);
  }

  static async handleReviewCompleted(payload: ReviewCompletedEvent): Promise<void> {
    const { jobId, repoId, prNumber } = payload;

    logger.info({ jobId, repoId, prNumber }, "Processing 'engineering.review.completed' event");

    // 1. Lookup PR metadata (installation_id + repo_full_name) from github_svc.
    const prRecord = await PullRequestsRepository.findByRepoAndNumber(BigInt(repoId), prNumber);
    if (!prRecord) {
      logger.error(
        { jobId, repoId, prNumber },
        'Pull request record not found in github-service database; cannot publish review'
      );
      return;
    }

    const installationId = Number(prRecord.installation_id);
    if (!Number.isFinite(installationId) || installationId <= 0) {
      logger.error(
        { jobId, repoId, prNumber, installationId: prRecord.installation_id.toString() },
        'Pull request is missing a valid GitHub installation_id; cannot publish review'
      );
      return;
    }

    // 2. Fetch the canonical persisted review report from ai-review-service.
    const report = await this.fetchReviewReport(jobId);
    if (!report) {
      return;
    }

    // 3. Post summary + valid inline comments to GitHub.
    const result = await GithubService.publishPullRequestReview({
      installationId,
      repoFullName: prRecord.repo_full_name,
      prNumber,
      report,
    });

    logger.info(
      {
        jobId,
        repoFullName: prRecord.repo_full_name,
        prNumber,
        githubReviewId: result.githubReviewId,
        inlineCommentsCount: result.inlineCommentsCount,
        summaryFindingsCount: result.summaryFindingsCount,
      },
      'Posted AI review to GitHub pull request'
    );

    // 4. Notify downstream services (e.g. notification-service).
    await PipelinePublisher.publishReviewPublished({
      jobId,
      repoId,
      prNumber,
      githubReviewId: result.githubReviewId,
      riskScore: report.risk_score,
      findingsCount: report.findings.length,
    });
  }
}

