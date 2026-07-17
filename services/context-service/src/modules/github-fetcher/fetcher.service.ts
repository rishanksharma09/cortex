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
  static async fetchPullRequestMetadata(installationId: number, repoFullName: string, prNumber: number) {
    try {
      const octokit = await getOctokitForInstallation(installationId);
      const [owner, repo] = repoFullName.split('/');

      const { data: pr } = await octokit.rest.pulls.get({
        owner,
        repo,
        pull_number: prNumber
      });

      const prDescription = pr.body || '';
      
      const issueRegex = /(?:fix|fixes|fixed|resolve|resolves|resolved|close|closes|closed)\s+#(\d+)/gi;
      const issueNumbers = new Set<number>();
      let match;
      while ((match = issueRegex.exec(prDescription)) !== null) {
        issueNumbers.add(parseInt(match[1], 10));
      }

      const relatedIssues = [];
      for (const issueNum of issueNumbers) {
        try {
          const { data: issue } = await octokit.rest.issues.get({
            owner,
            repo,
            issue_number: issueNum
          });
          relatedIssues.push({
            number: issue.number,
            title: issue.title,
            body: issue.body || ''
          });
        } catch (err) {
          logger.warn({ issueNum, err: err as Error }, 'Failed to fetch linked issue.');
        }
      }

      return {
        prDescription,
        relatedIssues
      };
    } catch (error) {
      logger.error({ err: error as Error }, 'Failed to fetch PR metadata from GitHub');
      throw error;
    }
  }
}
