import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import { getUserAsync } from '../../grpc/clients/authClient';
import { logger } from '../../utils/logger';

import { createProxyMiddleware } from 'http-proxy-middleware';
import { config } from '../../config/env';
import { authProxy } from '../../middleware/authProxy';
import { authRateLimiter } from '../../middleware/rateLimiter';

const router = Router();

router.get('/github/login', authProxy);
router.get('/github/callback', authProxy);
router.post('/refresh', authProxy);

router.get('/me', requireAuth, authRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = req.user!.userId;

        const userProfile = await getUserAsync(userId);

        res.status(200).json({
            status: 'success',
            data: userProfile
        });
    } catch (error) {
        next(error);
    }
});


router.post('/logout', authProxy);

export default router;
