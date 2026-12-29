import { producer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import type { GitHubWebhookPayload } from './webhooks.types.js';
import { PullRequestsRepository } from '../pull-requests/pull-requests.repository.js';
import { PipelinePublisher } from '../pipeline/pipeline.publisher.js';

export class WebhooksService {
  
  static async handlePullRequestEvent(action: string, payload: GitHubWebhookPayload) {
    const { pull_request, repository, installation } = payload;

    if (!pull_request || !repository) return;

    if (action === 'opened' || action === 'synchronize') {
      logger.info(`Processing PR #${pull_request.number} for repo ${repository.full_name}`);
      
      await PullRequestsRepository.upsertFromWebhook(payload);

      await producer.send({
        topic: 'engineering.pr.opened',
        messages: [
          { 
            value: JSON.stringify({
              repoId: repository.id,
              installationId: installation?.id,
              prNumber: pull_request.number,
              commitSha: pull_request.head?.sha
            }) 
          }
        ]
      });

    } else if (action === 'closed') {
      logger.info(`PR #${pull_request.number} closed, updating database.`);
      
      await PullRequestsRepository.markAsClosed(payload);

      if (pull_request.merged) {
        const mergedSha = pull_request.merge_commit_sha ?? pull_request.head?.sha ?? '';
        await PipelinePublisher.publishPrMerged({
          repoId: String(repository.id),
          repoFullName: repository.full_name,
          prNumber: pull_request.number,
          mergedSha,
          ...(installation?.id !== undefined ? { installationId: String(installation.id) } : {}),
          ...(pull_request.title ? { prTitle: pull_request.title } : {}),
          ...(pull_request.body ? { prBody: pull_request.body.slice(0, 4000) } : {}),
          ...(pull_request.user?.login ? { author: pull_request.user.login } : {}),
          ...(pull_request.base?.ref ? { baseBranch: pull_request.base.ref } : {}),
          ...(pull_request.head?.ref ? { headBranch: pull_request.head.ref } : {}),
        });
      }
    }
  }
}
