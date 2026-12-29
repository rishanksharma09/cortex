import { getOctokitForInstallation } from '../../infrastructure/github/github.client.js';
import logger from '../../utils/logger.js';

export interface ImpactedFileCode {
  path: string;
  content: string;
  truncated: boolean;
}

const MAX_CALLER_FILES = 5;
const MAX_CALLER_FILE_BYTES = 20_000;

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
      const headSha = pr.head?.sha || '';
      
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
        headSha,
        relatedIssues
      };
    } catch (error) {
      logger.error({ err: error as Error }, 'Failed to fetch PR metadata from GitHub');
      throw error;
    }
  }

  /**
   * Fetches live source code for a small set of impacted caller files identified by Neo4j.
   * Degrades gracefully per file so a single missing/binary/large file never fails the review.
   */
  static async fetchFileContents(
    installationId: number,
    repoFullName: string,
    filePaths: string[],
    ref?: string
  ): Promise<ImpactedFileCode[]> {
    const targets = filePaths.slice(0, MAX_CALLER_FILES);
    if (targets.length === 0) {
      return [];
    }

    const [owner, repo] = repoFullName.split('/');
    if (!owner || !repo) {
      return [];
    }

    let octokit;
    try {
      octokit = await getOctokitForInstallation(installationId);
    } catch (error) {
      logger.warn({ err: error as Error, repoFullName }, 'Failed to initialize Octokit for caller file fetch');
      return [];
    }

    const results = await Promise.allSettled(
      targets.map(async (filePath): Promise<ImpactedFileCode | null> => {
        const response = await octokit.rest.repos.getContent({
          owner,
          repo,
          path: filePath,
          ...(ref ? { ref } : {}),
          mediaType: { format: 'raw' },
        });

        const raw: unknown = response.data;
        if (typeof raw !== 'string') {
          return null;
        }
        if (raw.includes('\0')) {
          return null;
        }

        const truncated = raw.length > MAX_CALLER_FILE_BYTES;
        return {
          path: filePath,
          content: truncated ? raw.slice(0, MAX_CALLER_FILE_BYTES) : raw,
          truncated,
        };
      })
    );

    const files: ImpactedFileCode[] = [];
    for (let i = 0; i < results.length; i++) {
      const outcome = results[i];
      if (outcome.status === 'fulfilled' && outcome.value !== null) {
        files.push(outcome.value);
      } else if (outcome.status === 'rejected') {
        logger.warn(
          { repoFullName, filePath: targets[i], err: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason) },
          'Failed to fetch impacted caller file from GitHub; skipping'
        );
      }
    }

    return files;
  }
}
