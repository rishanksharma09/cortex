import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import logger from '../../utils/logger.js';
import { getOctokitForInstallation } from '../../infrastructure/github/github.client.js';
export class DownloaderService {
  
  static async downloadFiles(jobId: string, repoId: string,installationId:string, prNumber: number, files: any[]): Promise<string> {
    logger.info({ jobId, fileCount: files.length }, 'Starting file download for static analysis...');
    
    const tmpDir = path.join(os.tmpdir(), `cortex-tool-service-${jobId}`);
    await fs.mkdir(tmpDir, { recursive: true });

    try {
      const [owner, repo] = repoId.split('/');

      const octokit = await getOctokitForInstallation(parseInt(installationId));

      const { data: pr } = await octokit.rest.pulls.get({
        owner,
        repo,
        pull_number: prNumber,
      });
      const headSha = pr.head.sha;

      for (const file of files) {
        if (!file.filename) continue;

        try {
          const { data } = await octokit.rest.repos.getContent({
            owner,
            repo,
            path: file.filename,
            ref: headSha,
            mediaType: {
              format: 'raw', 
            }
          });

          const filePath = path.join(tmpDir, file.filename);
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, String(data), 'utf8');
          
        } catch (err) {
          logger.warn({ err, file: file.filename }, 'Could not download file. It might have been deleted.');
        }
      }

      logger.info({ jobId, tmpDir }, 'Successfully downloaded all files to temporary directory');
      return tmpDir;

    } catch (error) {
      logger.error({ err: error as Error, jobId }, 'Failed to download files');
      throw error;
    }
  }
}
