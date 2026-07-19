import { Octokit } from '@octokit/rest';
import { createAppAuth } from '@octokit/auth-app';
import { env } from '../../config/env.js';
import logger from '../../utils/logger.js';

export const getOctokitForInstallation = async (installationId: number) => {
  try {
    const octokit = new Octokit({
      authStrategy: createAppAuth,
      auth: {
        appId: env.GITHUB_APP_ID,
        privateKey: env.GITHUB_PRIVATE_KEY,
        installationId: installationId,
      },
    });
    return octokit;
  } catch (error) {
    logger.error({err: error as Error },'Failed to create authenticated Octokit client');
    throw error;
  }
};
