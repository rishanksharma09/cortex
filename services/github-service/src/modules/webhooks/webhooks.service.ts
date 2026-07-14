import { producer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import type { GitHubWebhookPayload } from './webhooks.types.js';
import { PullRequestsRepository } from '../pull-requests/pull-requests.repository.js';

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
              prNumber: pull_request.number,
              repoFullName: repository.full_name,
              installationId: installation?.id,
              action: action,
              latestCommitSha: pull_request.head?.sha
            }) 
          }
        ]
      });

    } else if (action === 'closed') {
      logger.info(`PR #${pull_request.number} closed, updating database.`);
      
      await PullRequestsRepository.markAsClosed(payload);
    }
  }
}
