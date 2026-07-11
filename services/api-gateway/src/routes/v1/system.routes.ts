import { Router, Request, Response } from 'express';

const router = Router();

// Health check endpoint
router.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', service: 'api-gateway', timestamp: new Date().toISOString() });
});

// Metrics placeholder
router.get('/metrics', (req: Request, res: Response) => {
  // TODO: Export Prometheus metrics here
  res.status(200).send('# Prometheus Metrics Placeholder\n');
});

export default router;
