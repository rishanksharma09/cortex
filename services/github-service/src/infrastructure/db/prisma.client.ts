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

import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const createPrismaClient = () => {
  const url = new URL(env.DATABASE_URL);
  const schema = url.searchParams.get('schema') || 'public';
  url.searchParams.set('options', `-c search_path=${schema}`);
  
  const pool = new pg.Pool({ connectionString: url.toString() });
  const adapter = new PrismaPg(pool);
  
  return new PrismaClient({
    adapter,
    log: prismaLogOptions,
  });
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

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
