import { verifyToken, AccessTokenPayload } from "../../utils/jwt";
import logger from "../../utils/logger";

export const validateToken = (call: any, callback: any) => {
  const { token } = call.request;
  try {
    const decoded = verifyToken<AccessTokenPayload>(token);
    logger.debug({ userId: decoded.userId }, "gRPC ValidateToken: success");
    callback(null, {
      valid: true,
      userId: decoded.userId,
      organizationId: decoded.orgId,
    });
  } catch {
    logger.warn("gRPC ValidateToken: invalid or expired token");
    callback(null, { valid: false, userId: "", organizationId: "" });
  }
};
