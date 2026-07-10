import crypto from "crypto";
import { generateState } from "arctic";
import { githubProvider, getGitHubUser } from "../../utils/github";
import { signAccessToken, signRefreshToken, verifyToken, RefreshTokenPayload } from "../../utils/jwt";
import { hashToken, compareTokenHash } from "../../utils/hash";
import { userService } from "../user/user.service";
import { userRepository } from "../user/user.repository";
import { UnauthorizedError, BadRequestError } from "../../errors";
import { AuthTokens } from "./auth.types";

export const authService = {

  getGitHubAuthorizationUrl: () => {
    const state = generateState();
    const url = githubProvider.createAuthorizationURL(state, ["read:user", "user:email"]);
    return { url: url.toString(), state };
  },

  handleGitHubCallback: async (code: string, state: string, savedState: string | undefined): Promise<{ user: any; tokens: AuthTokens }> => {
    if (!savedState || state !== savedState) {
      throw new BadRequestError("Invalid state parameter. CSRF validation failed.", "CSRF_ERROR");
    }

    try {
      
      const tokens = await githubProvider.validateAuthorizationCode(code);
      const gitHubAccessToken = tokens.accessToken();

      const githubProfile = await getGitHubUser(gitHubAccessToken);

      const user = await userService.findOrCreateUser(githubProfile);

      const sessionTokens = await authService.issueSessionTokens(user.id, user.organizationId, user.githubLogin);

      return { user, tokens: sessionTokens };
    } catch (error: any) {
      if (error.statusCode) throw error;
      throw new UnauthorizedError(`Authentication failed: ${error.message}`, "AUTH_FAILED");
    }
  },


  refreshSession: async (rawRefreshToken: string): Promise<AuthTokens> => {
    const incomingHash = hashToken(rawRefreshToken);

    const dbToken = await userRepository.findRefreshToken(incomingHash);
    if (!dbToken || dbToken.isRevoked || dbToken.expiresAt < new Date()) {
      throw new UnauthorizedError("Session expired or invalid", "SESSION_EXPIRED");
    }

    
    let decoded: RefreshTokenPayload;
    try {
      decoded = verifyToken<RefreshTokenPayload>(rawRefreshToken);
    } catch {
      throw new UnauthorizedError("Session expired or invalid", "SESSION_EXPIRED");
    }

    const user = await userRepository.findUserById(dbToken.userId);
    if (!user) {
      throw new UnauthorizedError("User not found", "USER_NOT_FOUND");
    }

    
    await userRepository.revokeRefreshToken(incomingHash);


    return authService.issueSessionTokens(user.id, user.organizationId, user.githubLogin);
  },

  
  logout: async (rawRefreshToken: string): Promise<void> => {
    const incomingHash = hashToken(rawRefreshToken);
    await userRepository.revokeRefreshToken(incomingHash);
  },

  // Helper to generate access and refresh tokens, and store the refresh token hash
  issueSessionTokens: async (userId: string, orgId: string, githubLogin: string): Promise<AuthTokens> => {
    const tokenId = crypto.randomUUID();

    const accessToken = signAccessToken({ userId, orgId, githubLogin });
    const refreshToken = signRefreshToken({ userId, tokenId });

    // Store the hash of the refresh token in the database
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // Expires in 30 days

    await userRepository.saveRefreshToken(userId, hashToken(refreshToken), expiresAt);

    return { accessToken, refreshToken };
  },
};
