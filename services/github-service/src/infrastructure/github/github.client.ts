import { Octokit } from 'octokit';
import { createAppAuth } from '@octokit/auth-app';
import { env } from '../../config/env.js';


export function getOctokitForInstallation(installationId: number): Octokit {
  
  return new Octokit({
    authStrategy: createAppAuth,
    auth: {
      appId: env.GITHUB_APP_ID,
      privateKey: env.GITHUB_PRIVATE_KEY.replace(/\\n/g, '\n'),
      installationId: installationId,
    },
  });
  
}
