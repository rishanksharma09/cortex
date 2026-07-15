import {PrismaClient} from '@prisma/client';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import logger from '../../utils/logger.js';

const connectionString = process.env.DATABASE_URL || 'postgres://user:password@localhost:5432/cortex?schema=workflow';

const pool = new pg.Pool({ connectionString });
const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({
  adapter,
  log: ['query', 'info', 'warn', 'error'],
});

prisma.$on('query' as never, (e: any) => {
  logger.debug({ query: e.query, params: e.params, duration: e.duration }, 'Prisma Query');
});
