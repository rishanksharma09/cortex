import cron from "node-cron";
import prisma from "../db/client";
import logger from "./logger";

const pruneExpiredTokens = async () => {
  try {
    const result = await prisma.refreshToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { isRevoked: true },
        ],
      },
    });
    if (result.count > 0) {
      logger.info({ count: result.count }, "Garbage collection: Pruned expired/revoked sessions");
    }
  } catch (error) {
    logger.error({ error }, "Failed to prune expired tokens");
  }
};

export const startJobs = () => {
  pruneExpiredTokens();
  cron.schedule("0 2 * * *", pruneExpiredTokens);
  logger.info("Token pruning cron job scheduled (daily at 2:00 AM)");
};