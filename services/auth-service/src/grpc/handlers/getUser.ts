import * as grpc from "@grpc/grpc-js";
import { userRepository } from "../../modules/user/user.repository";

export const getUser = async (call: any, callback: any) => {
  const { userId } = call.request;
  try {
    const user = await userRepository.findUserById(userId);
    if (!user) {
      return callback({ code: grpc.status.NOT_FOUND, message: "User not found" });
    }
    callback(null, {
      userId: user.id,
      githubId: user.githubId,
      email: user.email ?? "",
      organizationId: user.organizationId,
    });
  } catch {
    callback({ code: grpc.status.INTERNAL, message: "Internal server error" });
  }
};
