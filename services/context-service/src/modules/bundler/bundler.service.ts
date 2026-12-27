import logger from '../../utils/logger.js';
import parseDiff from 'parse-diff';
import { IGNORED_EXTENSIONS } from './bundler.contstants.js';
import type { MemoryBundle } from '../memory/memory.service.js';
import path from 'path';


export class BundlerService {
  static async createBundle(
    diff: string,
    prMetadata: { prDescription: string; relatedIssues: any[] },
    metadata: any,
    memoryBundle?: MemoryBundle
  ) {
    logger.info('Creating context bundle from diff...');
    const parsedFiles = parseDiff(diff);

    const relevantFiles = parsedFiles.filter(file => {

      const ext = file.to ? path.extname(file.to) : '';

      if (IGNORED_EXTENSIONS.includes(ext)) return false;

      const filename = file.to || file.from || '';
      if (filename.includes('package-lock.json') || filename.includes('yarn.lock')) return false;

      // Skip empty diffs
      if (file.chunks.length === 0) return false;

      return true;
    });

    const filePaths = relevantFiles
      .map(file => file.to || file.from)
      .filter(Boolean) as string[];

    const cleanedFiles = relevantFiles.map(file => ({
      filename: file.to || file.from,
      additions: file.additions,
      deletions: file.deletions,
      changes: file.chunks.map(chunk => chunk.content).join('\n')
    }));

    return {
      git_diff: diff,
      files: filePaths,
      parsedFiles: cleanedFiles,
      metadata,
      prMetadata,
      memory_bundle: memoryBundle ?? { docs: [], degraded: false }
    };
  }
}
