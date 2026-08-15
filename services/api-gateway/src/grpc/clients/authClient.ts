import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import path from 'path';
import { config } from '../../config/env';

const PROTO_PATH = process.env.NODE_ENV === 'production'
  ? path.resolve(process.cwd(), 'shared/proto/auth.proto')
  : path.resolve(__dirname, '../../../../../shared/proto/auth.proto');

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});


const protoDescriptor = grpc.loadPackageDefinition(packageDefinition) as any;
const authService = protoDescriptor.cortex.v1.AuthService;

export const authClient = new authService(
  config.authServiceGrpcUrl,
  grpc.credentials.createInsecure()
);

export const validateTokenAsync = (token: string): Promise<{ valid: boolean; user_id: string; organization_id: string }> => {
  return new Promise((resolve, reject) => {
    authClient.ValidateToken({ token }, (error: grpc.ServiceError | null, response: any) => {
      if (error) {
        return reject(error);
      }
      resolve(response);
    });
  });
};

export const getUserAsync = (userId: string): Promise<{ user_id: string; github_id: string; email: string; organization_id: string }> => {
  return new Promise((resolve, reject) => {
    authClient.GetUser({ user_id: userId }, (error: grpc.ServiceError | null, response: any) => {
      if (error) {
        return reject(error);
      }
      resolve(response);
    });
  });
};
