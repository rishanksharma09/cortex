import { prisma } from '../../infrastructure/db/prisma.client.js';
import { GetJobsQuery } from './jobs.schemas.js';

export class JobsRepository {
  static async findJobs(query: GetJobsQuery) {
    const skip = (query.page - 1) * query.limit;

    const where: any = {};
    if (query.repoId) where.repoId = query.repoId;
    if (query.installationId) where.installationId = query.installationId;
    if (query.status) where.status = query.status;

    const [jobs, total] = await Promise.all([
      prisma.reviewJob.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { startedAt: 'desc' },
        include: { repository: true },
      }),
      prisma.reviewJob.count({ where }),
    ]);

    return {
      data: jobs.map(job => ({
        ...job,
        repoId: job.repoId.toString(),
        installationId: job.installationId.toString(),
        repository: {
          ...job.repository,
          id: job.repository.id.toString(),
          installationId: job.repository.installationId.toString()
        }
      })),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  static async findJobById(id: string) {
    const job = await prisma.reviewJob.findUnique({
      where: { id },
      include: { repository: true },
    });

    if (!job) return null;

    // Convert BigInts to strings for JSON serialization
    return {
      ...job,
      repoId: job.repoId.toString(),
      installationId: job.installationId.toString(),
      repository: {
        ...job.repository,
        id: job.repository.id.toString(),
        installationId: job.repository.installationId.toString()
      }
    };
  }
}
