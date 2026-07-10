import jwt from "jsonwebtoken";
import { config } from "../config";
import { UnauthorizedError } from "../errors";

export interface AccessTokenPayload {
  userId: string;
  orgId: string;
  githubLogin: string;
}

export interface RefreshTokenPayload {
  userId: string;
  tokenId: string;
}

export const signAccessToken = (payload: AccessTokenPayload): string => {
  return jwt.sign({ ...payload }, config.JWT_PRIVATE_KEY, {
    algorithm: "RS256",
    expiresIn: config.ACCESS_TOKEN_EXPIRY as jwt.SignOptions["expiresIn"],
  });
};

export const signRefreshToken = (payload: RefreshTokenPayload): string => {
  return jwt.sign({ ...payload }, config.JWT_PRIVATE_KEY, {
    algorithm: "RS256",
    expiresIn: config.REFRESH_TOKEN_EXPIRY as jwt.SignOptions["expiresIn"],
  });
};

export const verifyToken = <T extends object>(token: string): T => {
  try {
    const decoded = jwt.verify(token, config.JWT_PUBLIC_KEY, {
      algorithms: ["RS256"],
    });
    return decoded as T;
  } catch (error: any) {
    if (error.name === "TokenExpiredError") {
      throw new UnauthorizedError("Token has expired", "TOKEN_EXPIRED");
    }
    if (error.name === "JsonWebTokenError") {
      throw new UnauthorizedError("Invalid token signature", "INVALID_TOKEN");
    }
    throw new UnauthorizedError("Authentication failed", "UNAUTHENTICATED");
  }
};
