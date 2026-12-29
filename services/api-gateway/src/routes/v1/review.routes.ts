import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import { authRateLimiter } from '../../middleware/rateLimiter';
import { config } from '../../config/env';

const router = Router();
const DEFAULT_TIMEOUT_MS = 15_000;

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
    const wfBase = config.workflowServiceHttpUrl.replace(/\/+$/, '');
    const params = new URLSearchParams();
    for (const key of ['installationId', 'repoId', 'status', 'page', 'limit']) {
      const value = req.query[key];
      if (typeof value === 'string' && value.trim()) {
        params.set(key, value.trim());
      }
    }
    const qs = params.toString();
    const { status, data } = await fetchJson(`${wfBase}/api/v1/jobs${qs ? `?${qs}` : ''}`);
    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});

router.post('/findings/:findingId/feedback', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const aiBase = config.aiReviewServiceUrl.replace(/\/+$/, '');
    const { action, comment } = req.body ?? {};
    const { status, data } = await fetchJson(
      `${aiBase}/reviews/findings/${encodeURIComponent(req.params.findingId)}/feedback`,
      {
        method: 'POST',
        body: JSON.stringify({
          user_id: req.user!.userId,
          action,
          ...(typeof comment === 'string' && comment.trim() ? { comment: comment.trim() } : {}),
        }),
      }
    );
    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});

router.post('/:jobId/retry', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const wfBase = config.workflowServiceHttpUrl.replace(/\/+$/, '');
    const { status, data } = await fetchJson(
      `${wfBase}/api/v1/jobs/${encodeURIComponent(req.params.jobId)}/retry`,
      { method: 'POST' }
    );
    res.status(status).json(data);
  } catch (error) {
    next(error);
  }
});

router.get('/:jobId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const wfBase = config.workflowServiceHttpUrl.replace(/\/+$/, '');
    const aiBase = config.aiReviewServiceUrl.replace(/\/+$/, '');
    const encodedJobId = encodeURIComponent(req.params.jobId);

    const [jobResp, reportResp] = await Promise.all([
      fetchJson(`${wfBase}/api/v1/jobs/${encodedJobId}`),
      fetchJson(`${aiBase}/reviews/${encodedJobId}`).catch(() => ({
        ok: false,
        status: 503,
        data: null,
      })),
    ]);

    if (!jobResp.ok) {
      res.status(jobResp.status).json(jobResp.data);
      return;
    }

    res.status(200).json({
      data: {
        job: jobResp.data?.data ?? null,
        report: reportResp.ok ? reportResp.data : null,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;

