import { Router } from 'express';
import { WebhooksController } from './webhooks.controller.js';

export const webhookRoutes = Router();

webhookRoutes.post('/', WebhooksController.handleIncomingWebhook);
