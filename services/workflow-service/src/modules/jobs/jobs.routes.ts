import { Router } from 'express';
import { JobsController } from './jobs.controller.js';

const router = Router();

router.get('/', JobsController.getJobs);

router.get('/:id', JobsController.getJobById);

router.post('/:id/retry', JobsController.retryJob);

export default router;
