import { Request, Response, NextFunction } from "express";
import { verifyToken, AccessTokenPayload } from "../utils/jwt";
import { UnauthorizedError } from "../errors";


export interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
}


export const authenticate = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;
    

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedError("Authorization header is missing or invalid", "TOKEN_MISSING");
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      throw new UnauthorizedError("Authorization token is missing", "TOKEN_MISSING");
    }

    const decoded = verifyToken<AccessTokenPayload>(token);

    req.user = decoded;

    return next();
  } catch (error) {
    return next(error);
  }
};
