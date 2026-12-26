import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { env } from '../../config/env.js';
import { WebhookSignatureError, InvalidPayloadError } from '../../core/errors/index.js';
import { WebhooksService } from './webhooks.service.js';
import { InstallationsService } from '../installations/installations.service.js';

export class WebhooksController {
  

  private static verifySignature(req: Request) {
    const signature = req.headers['x-hub-signature-256'] as string;
    
    if (!signature) {
      throw new WebhookSignatureError("Missing x-hub-signature-256 header");
    }

    const rawBody = (req as any).rawBody;
    if (!rawBody) {
      throw new InvalidPayloadError("Raw body is missing, cannot verify signature");
    }

    const hmac = crypto.createHmac('sha256', env.GITHUB_WEBHOOK_SECRET);
    hmac.update(rawBody);
    const calculatedSignature = `sha256=${hmac.digest('hex')}`;

    const sigBuf = Buffer.from(signature);
    const calcBuf = Buffer.from(calculatedSignature);

    if (sigBuf.length !== calcBuf.length || !crypto.timingSafeEqual(sigBuf, calcBuf)) {
      throw new WebhookSignatureError("Signatures do not match");
    }
  }


  static async handleIncomingWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {

      WebhooksController.verifySignature(req);

      const eventName = req.headers['x-github-event'] as string;
      const payload = req.body;

      if (eventName === 'pull_request' && payload.action) {
        await WebhooksService.handlePullRequestEvent(payload.action, payload);
      } else if (eventName === 'installation') {
        await InstallationsService.handleInstallationEvent(payload);
      } else if (eventName === 'installation_repositories') {
        await InstallationsService.handleInstallationRepositoriesEvent(payload);
      }

      res.status(200).send({ success: true });
    } catch (error) {
      next(error);
    }
  }
}
