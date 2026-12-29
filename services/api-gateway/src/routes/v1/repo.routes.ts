import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import { authRateLimiter } from '../../middleware/rateLimiter';
import { config } from '../../config/env';

const router = Router();
const DEFAULT_TIMEOUT_MS = 15_000;
const INDEX_TIMEOUT_MS = 120_000;

async function fetchJson(url: string, init?: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  return { ok: response.ok, status: response.status, data };
}

router.use(requireAuth, authRateLimiter);

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const base = config.workflowServiceHttpUrl.replace(/\/+$/, '');
    const params = new URLSearchParams();
    if (typeof req.query.installationId === 'string' && req.query.installationId.trim()) {
      params.set('installationId', req.query.installationId.trim());
    }
    const qs = params.toString();
    const { status, data } = await fetchJson(`${base}/api/v1/repositories${qs ? `?${qs}` : ''}`);
    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});

router.get('/:repoId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const base = config.workflowServiceHttpUrl.replace(/\/+$/, '');
    const { status, data } = await fetchJson(
      `${base}/api/v1/repositories/${encodeURIComponent(req.params.repoId)}`
    );
    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});

router.post('/:repoId/index', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const wfBase = config.workflowServiceHttpUrl.replace(/\/+$/, '');
    const idxBase = config.indexingServiceUrl.replace(/\/+$/, '');

    const repoResp = await fetchJson(
      `${wfBase}/api/v1/repositories/${encodeURIComponent(req.params.repoId)}`
    );
    if (!repoResp.ok || !repoResp.data?.data) {
      res.status(repoResp.status).json(repoResp.data ?? { error: 'Repository not found' });
      return;
    }

    const repo = repoResp.data.data;
    const { status, data } = await fetchJson(
      `${idxBase}/index`,
      {
        method: 'POST',
        body: JSON.stringify({
          repoId: String(repo.id),
          installationId: String(repo.installationId),
          fullName: String(repo.fullName),
        }),
      },
      INDEX_TIMEOUT_MS
    );

    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});

router.post('/:repoId/memory/query', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const idxBase = config.indexingServiceUrl.replace(/\/+$/, '');
    const body = req.body ?? {};
    const { status, data } = await fetchJson(`${idxBase}/memory/query`, {
      method: 'POST',
      body: JSON.stringify({
        repoId: String(req.params.repoId),
        queryText: typeof body.queryText === 'string' ? body.queryText : '',
        changedFiles: Array.isArray(body.changedFiles) ? body.changedFiles : [],
        limit: typeof body.limit === 'number' ? body.limit : 6,
        prLimit: typeof body.prLimit === 'number' ? body.prLimit : 3,
        graphLimit: typeof body.graphLimit === 'number' ? body.graphLimit : 25,
        scoreThreshold: typeof body.scoreThreshold === 'number' ? body.scoreThreshold : 0.35,
      }),
    });

    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});

export default router;

