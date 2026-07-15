import { producer } from '../../infrastructure/kafka/kafka.client.js';
import logger from '../../utils/logger.js';
import type { GitHubWebhookPayload } from '../webhooks/webhooks.types.js';

export class InstallationsService {
  /**
   * Handles the 'installation' webhook event (when an app is installed/deleted).
   */
  static async handleInstallationEvent(payload: GitHubWebhookPayload) {
    const { action, installation, repositories } = payload;
    if (!installation) return;

    if (action === 'created' && repositories) {
      logger.info(`GitHub App installed on ${repositories.length} repositories.`);
      
      // 1. Tell Indexing Service to index the repos
      await this.publishRepositoriesConnected(installation.id, repositories);

      // 2. Tell Auth Service to update the Organizations table!
      if (installation.account) {
        await producer.send({
          topic: 'engineering.installation.created',
          messages: [{
            value: JSON.stringify({
              installationId: installation.id,
              githubOrgId: installation.account.id,
              githubOrgName: installation.account.login
            })
          }]
        });
        logger.info(`Published 'engineering.installation.created' for Auth Service`);
      }

    } else if (action === 'deleted') {
      logger.info(`GitHub App uninstalled (Installation ID: ${installation.id})`);
      // We could publish a disconnected event here if needed
    }
  }

  /**
   * Handles the 'installation_repositories' webhook event (when repos are added/removed).
   */
  static async handleInstallationRepositoriesEvent(payload: GitHubWebhookPayload) {
    const { action, installation, repositories_added, repositories_removed } = payload;
    if (!installation) return;

    if (action === 'added' && repositories_added && repositories_added.length > 0) {
      logger.info(`${repositories_added.length} repositories added to installation ${installation.id}`);
      await this.publishRepositoriesConnected(installation.id, repositories_added);
    }

    if (action === 'removed' && repositories_removed && repositories_removed.length > 0) {
      logger.info(`${repositories_removed.length} repositories removed from installation ${installation.id}`);
    }
  }

  /**
   * Helper to publish events to Kafka for the Indexing Service.
   */
  private static async publishRepositoriesConnected(
    installationId: number, 
    repositories: { id: number; name: string; full_name: string }[]
  ) {
    const messages = repositories.map((repo) => ({
      value: JSON.stringify({
        installationId,
        repoId: repo.id,
        repoFullName: repo.full_name,
        repoName: repo.name,
        timestamp: new Date().toISOString()
      })
    }));

    if (messages.length > 0) {
      await producer.send({
        topic: 'engineering.repository.connected',
        messages
      });
      logger.info(`Published ${messages.length} 'engineering.repository.connected' events to Kafka`);
    }
  }
}
