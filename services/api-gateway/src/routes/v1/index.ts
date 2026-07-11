import { Router } from 'express';
import systemRoutes from './system.routes';
// import authRoutes from './auth.routes';
// import repoRoutes from './repo.routes';
// import reviewRoutes from './review.routes';

const router = Router();

router.use('/', systemRoutes);
// router.use('/auth', authRoutes);
// router.use('/repositories', repoRoutes);
// router.use('/reviews', reviewRoutes);

export default router;
