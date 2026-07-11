import * as grpc from "@grpc/grpc-js";
import { userRepository } from "../../modules/user/user.repository";
import logger from "../../utils/logger";

export const getUser = async (call: any, callback: any) => {
  const { userId } = call.request;
  try {
    const user = await userRepository.findUserById(userId);
    if (!user) {
      logger.warn({ userId }, "gRPC GetUser: user not found");
      return callback({ code: grpc.status.NOT_FOUND, message: "User not found" });
    }
    logger.debug({ userId }, "gRPC GetUser: success");
    callback(null, {
      userId: user.id,
      githubId: user.githubId,
      email: user.email ?? "",
      organizationId: user.organizationId,
    });
  } catch (error) {
    logger.error({ error, userId }, "gRPC GetUser: internal error");
    callback({ code: grpc.status.INTERNAL, message: "Internal server error" });
  }
};
