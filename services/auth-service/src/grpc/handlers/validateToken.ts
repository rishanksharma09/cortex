import { verifyToken, AccessTokenPayload } from "../../utils/jwt";

export const validateToken = (call: any, callback: any) => {
  const { token } = call.request;
  try {
    const decoded = verifyToken<AccessTokenPayload>(token);
    callback(null, {
      valid: true,
      userId: decoded.userId,
      organizationId: decoded.orgId,
    });
  } catch {
    callback(null, { valid: false, userId: "", organizationId: "" });
  }
};
