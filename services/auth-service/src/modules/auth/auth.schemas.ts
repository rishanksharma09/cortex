import { z } from "zod";

// Validates the incoming query params on the GitHub redirect callback
export const callbackQuerySchema = z.object({
  code: z.string().min(1, "Authorization code is required"),
  state: z.string().min(1, "State parameter is required"),
});
