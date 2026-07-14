import { env } from "../../config/env.js";
import logger from "../../utils/logger.js";
import { PrismaClient } from "@prisma/client";


const prismaLogOptions = env.NODE_ENV === "development"
  ? [
      { emit: "event" as const, level: "query" as const },
      { emit: "stdout" as const, level: "info" as const },
      { emit: "stdout" as const, level: "warn" as const },
      { emit: "stdout" as const, level: "error" as const },
    ]
  : [{ emit: "stdout" as const, level: "error" as const }];


const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: prismaLogOptions,
  });

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}


if (env.NODE_ENV === "development") {
  (prisma as any).$on("query", (e: any) => {
    logger.debug(
      {
        query: e.query,
        params: e.params,
        duration: `${e.duration}ms`,
      },
      "Prisma DB Query"
    );
  });
}

export default prisma;
