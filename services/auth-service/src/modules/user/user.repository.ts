import prisma from "../../db/client";
import { CreateUserDTO, FindOrCreateOrgDTO } from "./user.types";

export const userRepository = {

  findUserByGithubId: async (githubId: string) => {
    return prisma.user.findUnique({
      where: { githubId },
      include: { organization: true },
    });
  },

  findUserById: async (id: string) => {
    return prisma.user.findUnique({
      where: { id },
      include: { organization: true },
    });
  },

  createUser: async (data: CreateUserDTO) => {
    return prisma.user.create({
      data,
      include: { organization: true },
    });
  },

  findOrCreateOrg: async (data: FindOrCreateOrgDTO) => {
    return prisma.organization.upsert({
      where: { githubOrgId: data.githubOrgId },
      update: {}, 
      create: {
        githubOrgId: data.githubOrgId,
        githubOrgName: data.githubOrgName,
      },
    });
  },

  saveRefreshToken: async (userId: string, tokenHash: string, expiresAt: Date) => {
    return prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });
  },

  findRefreshToken: async (tokenHash: string) => {
    return prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
  },

  revokeRefreshToken: async (tokenHash: string) => {
    return prisma.refreshToken.updateMany({
      where: { tokenHash },
      data: { isRevoked: true },
    });
  },
};
