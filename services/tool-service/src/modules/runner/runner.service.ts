import { exec } from 'child_process';
import { promisify } from 'util';
import logger from '../../utils/logger.js';
const execAsync = promisify(exec);

export class RunnerService {
    static async runSemgrep(tmpDir: string): Promise<any> {
        try {
          const command = `semgrep --config "p/default" --config "p/secrets" --json ${tmpDir}`;
          const { stdout, stderr } = await execAsync(command);
          
          return JSON.parse(stdout);
          
        } catch (error: any) {
          if (error.stdout) {
            return JSON.parse(error.stdout);
            }
            
            logger.error({ err: error, tmpDir }, 'Semgrep failed catastrophically');
            throw error;
        }
    }
}

