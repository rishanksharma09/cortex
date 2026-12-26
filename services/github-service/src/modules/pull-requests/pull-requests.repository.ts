import { prisma } from '../../infrastructure/db/prisma.client.js';
import type { GitHubWebhookPayload } from '../webhooks/webhooks.types.js';

export class PullRequestsRepository {
  
  static async upsertFromWebhook(payload: GitHubWebhookPayload) {
    const { pull_request, repository, installation } = payload;
    
  
    if (!pull_request || !repository) return null;

    return await prisma.pullRequest.upsert({
      where: { 
        repo_id_pr_number: {
          repo_id: BigInt(repository.id),
          pr_number: pull_request.number
        }
      },
      update: { 
        status: 'OPEN',
        latest_commit_sha: pull_request.head?.sha,
        title: pull_request.title,
      },
      create: {
        pr_number: pull_request.number,
        repo_id: BigInt(repository.id),
        repo_full_name: repository.full_name,
        installation_id: BigInt(installation?.id || 0),
        author: pull_request.user?.login || "unknown",
        title: pull_request.title || "Untitled",
        base_branch: pull_request.base?.ref || "unknown",
        head_branch: pull_request.head?.ref || "unknown",
        latest_commit_sha: pull_request.head?.sha,
        status: 'OPEN',
      }
    });
  }

  
  static async findByRepoAndNumber(repoId: bigint, prNumber: number) {
    return await prisma.pullRequest.findUnique({
      where: {
        repo_id_pr_number: {
          repo_id: repoId,
          pr_number: prNumber,
        },
      },
    });
  }

  static async markAsClosed(payload: GitHubWebhookPayload) {
    const { pull_request, repository } = payload;
    
    if (!pull_request || !repository) return null;

    return await prisma.pullRequest.update({
      where: { 
        repo_id_pr_number: {
          repo_id: BigInt(repository.id),
          pr_number: pull_request.number
        }
      },
      data: { status: pull_request.merged ? 'MERGED' : 'CLOSED' }
    }).catch(() => { 
      return null;
    });
  }
}
