import logger from '../../utils/logger.js';

export class BundlerService {
  static async createBundle(diff: string, metadata: any) {
    logger.info('Creating context bundle from diff...');
    // TODO: Parse diff, filter out lockfiles, format into JSON
    return {
      diffLength: diff.length,
      rawDiff: diff,
      metadata
    };
  }
}
