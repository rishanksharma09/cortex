import { Request, Response, NextFunction } from "express";
import { authService } from "./auth.service";
import { callbackQuerySchema } from "./auth.schemas";
import { config } from "../../config";

// Configuration for secure HttpOnly cookie
const COOKIE_NAME = "refreshToken";
const isHttpsFrontend = config.FRONTEND_URL.startsWith("https://");
const cookieOptions = {
  httpOnly: true,
  secure: isHttpsFrontend,
  sameSite: "lax" as const,
  path: "/", // Sent on both /auth/* and proxied /api/v1/auth/* routes
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
};

export const authController = {
  
  login: (req: Request, res: Response) => {
    const { url, state } = authService.getGitHubAuthorizationUrl();
    
    res.cookie("oauth_state", state, {
      httpOnly: true,
      secure: isHttpsFrontend,
      sameSite: "lax",
      maxAge: 10 * 60 * 1000,
    });

    return res.redirect(url);
  },

  callback: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { code, state } = callbackQuerySchema.parse(req.query);
      const savedState = req.cookies.oauth_state;

      res.clearCookie("oauth_state");

      const { tokens } = await authService.handleGitHubCallback(code, state, savedState);

      res.cookie(COOKIE_NAME, tokens.refreshToken, cookieOptions);

      return res.redirect(`${config.FRONTEND_URL}/auth/callback?token=${tokens.accessToken}`);
    } catch (error) {
      return next(error);
    }
  },


  refresh: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawRefreshToken = req.cookies[COOKIE_NAME];
      if (!rawRefreshToken) {
        return res.status(401).json({ success: false, error: "Session missing" });
      }

      const tokens = await authService.refreshSession(rawRefreshToken);

      // Rotate the refresh token cookie
      res.cookie(COOKIE_NAME, tokens.refreshToken, cookieOptions);

      return res.json({ success: true, accessToken: tokens.accessToken });
    } catch (error) {
      return next(error);
    }
  },

  
  logout: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawRefreshToken = req.cookies[COOKIE_NAME];
      if (rawRefreshToken) {
        await authService.logout(rawRefreshToken);
      }

      res.clearCookie(COOKIE_NAME, { path: "/" });
      return res.json({ success: true, message: "Logged out successfully" });
    } catch (error) {
      return next(error);
    }
  },

  
  me: (req: Request, res: Response) => {
    return res.json({ success: true, user: (req as any).user });
  },
};
