import { Router, Request, Response } from 'express';
import { config } from '../../config/env';
import { requireAuth } from '../../middleware/auth';

const router = Router();

router.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', service: 'api-gateway', timestamp: new Date().toISOString() });
});

router.get('/system/services', requireAuth, async (req: Request, res: Response) => {
  const targets = [
    { name: 'auth-service', url: `${config.authServiceHttpUrl.replace(/\/+$/, '')}/health` },
    { name: 'github-service', url: `${config.githubServiceHttpUrl.replace(/\/+$/, '')}/health` },
    { name: 'workflow-service', url: `${config.workflowServiceHttpUrl.replace(/\/+$/, '')}/health` },
    { name: 'context-service', url: `${config.contextServiceHttpUrl.replace(/\/+$/, '')}/health` },
    { name: 'tool-service', url: `${config.toolServiceHttpUrl.replace(/\/+$/, '')}/health` },
    { name: 'indexing-service', url: `${config.indexingServiceUrl.replace(/\/+$/, '')}/health` },
    { name: 'ai-review-service', url: `${config.aiReviewServiceUrl.replace(/\/+$/, '')}/health` },
  ];

  const checks = await Promise.all(
    targets.map(async (target) => {
      const start = Date.now();
      try {
        const resp = await fetch(target.url, { signal: AbortSignal.timeout(4000) });
        const body = await resp.json().catch(() => null);
        return {
          name: target.name,
          status: resp.ok ? 'up' : 'degraded',
          httpStatus: resp.status,
          latencyMs: Date.now() - start,
          details: body,
        };
      } catch (err) {
        return {
          name: target.name,
          status: 'down',
          httpStatus: null,
          latencyMs: Date.now() - start,
          details: { error: err instanceof Error ? err.message : String(err) },
        };
      }
    })
  );

  res.status(200).json({
    data: [
      {
        name: 'api-gateway',
        status: 'up',
        httpStatus: 200,
        latencyMs: 0,
        details: { service: 'api-gateway' },
      },
      ...checks,
    ],
  });
});

export default router;
