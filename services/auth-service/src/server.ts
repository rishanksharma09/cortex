import app from "./app";
import { config } from "./config";
import logger from "./utils/logger";
import prisma from "./db/client";
import { startJobs } from "./utils/jobs";

let server: any;

async function bootstrap() {
  try {
    await prisma.$connect();
    logger.info("Database connection established successfully");

    server = app.listen(config.PORT, () => {
      logger.info(`HTTP Server listening on port ${config.PORT} in [${config.NODE_ENV}] mode`);
    });

    startJobs();

  } catch (error) {
    logger.fatal({ error }, "Failed to bootstrap application");
    process.exit(1);
  }
}


const shutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  
  if (server) {
    server.close(async () => {
      logger.info("HTTP Server closed");
      
      try {
        await prisma.$disconnect();
        logger.info("Database connection closed");
        process.exit(0);
      } catch (error) {
        logger.error({ error }, "Error disconnecting database");
        process.exit(1);
      }
    });
  } else {
    process.exit(0);
  }
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

bootstrap();
