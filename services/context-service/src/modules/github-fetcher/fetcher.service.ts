import { getOctokitForInstallation } from '../../infrastructure/github/github.client.js';
import logger from '../../utils/logger.js';

export class GitHubFetcherService {
  static async fetchPullRequestDiff(installationId: number, repoFullName: string, prNumber: number) {
    try {
      const octokit = await getOctokitForInstallation(installationId);
      const [owner, repo] = repoFullName.split('/');
      
      const response = await octokit.rest.pulls.get({
        owner,
        repo,
        pull_number: prNumber,
        mediaType: {
          format: 'diff'
        }
      });
      
      return response.data as unknown as string;
    } catch (error) {
      logger.error({ err: error as Error }, 'Failed to fetch PR diff from GitHub');
      throw error;
    }
  }
  
}
