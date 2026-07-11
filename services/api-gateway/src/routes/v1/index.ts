import { Router } from 'express';
import systemRoutes from './system.routes';
import authRoutes from './auth.routes';


const router = Router();

router.use('/', systemRoutes);
router.use('/auth', authRoutes);


export default router;
