import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "path";
import { validateToken } from "./handlers/validateToken";
import { getUser } from "./handlers/getUser";
import logger from "../utils/logger";
import { config } from "../config";

const PROTO_PATH = process.env.NODE_ENV === 'production'
  ? path.resolve(process.cwd(), 'shared/proto/auth.proto')
  : path.join(__dirname, "../../../../shared/proto/auth.proto");

export const startGrpcServer = (): grpc.Server => {
  const packageDef = protoLoader.loadSync(PROTO_PATH, {
    keepCase: false,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
  });

  const proto = grpc.loadPackageDefinition(packageDef) as any;
  const server = new grpc.Server();

  server.addService(proto.cortex.v1.AuthService.service, {
    validateToken,
    getUser,
  });

  server.bindAsync(
    `0.0.0.0:${config.GRPC_PORT}`,
    grpc.ServerCredentials.createInsecure(),
    (err, port) => {
      if (err) {
        logger.fatal({ err }, "Failed to start gRPC server");
        process.exit(1);
      }
      logger.info(`gRPC server listening on port ${port} in [${config.NODE_ENV}] mode`);
    }
  );

  return server;
};
