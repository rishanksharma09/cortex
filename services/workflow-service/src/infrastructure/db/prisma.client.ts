import { PrismaClient } from '@prisma/client';
import logger from '../../utils/logger.js';

import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL || 'postgres://user:password@localhost:5432/cortex?schema=workflow_svc';

const url = new URL(connectionString);
const schema = url.searchParams.get('schema') || 'public';
url.searchParams.set('options', `-c search_path=${schema}`);

const pool = new pg.Pool({ connectionString: url.toString() });
const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({
  adapter,
  log: ['query', 'info', 'warn', 'error'],
});

prisma.$on('query' as never, (e: any) => {
  logger.debug({ query: e.query, params: e.params, duration: e.duration }, 'Prisma Query');
});
