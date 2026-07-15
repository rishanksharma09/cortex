import { Router } from 'express';
import { JobsController } from './jobs.controller.js';

const router = Router();

router.get('/', JobsController.getJobs);

router.get('/:id', JobsController.getJobById);

export default router;
