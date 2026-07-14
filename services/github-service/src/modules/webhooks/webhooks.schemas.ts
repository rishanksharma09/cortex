import { z } from 'zod';

// We passthrough the rest of the payload since GitHub sends massive JSON objects
// We only strictly validate that if we get a body, it's an object.
export const githubWebhookSchema = z.object({
  action: z.string().optional(),
}).passthrough();
