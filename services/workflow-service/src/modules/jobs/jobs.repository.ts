import { prisma } from '../../infrastructure/db/prisma.client.js';
import { GetJobsQuery, GetRepositoriesQuery } from './jobs.schemas.js';

export class JobsRepository {
  static async findRepositories(query: GetRepositoriesQuery) {
    const where: any = {};
    if (query.installationId !== undefined) where.installationId = query.installationId;

    const repos = await prisma.repository.findMany({
      where,
      orderBy: { fullName: 'asc' },
      include: {
        _count: { select: { reviewJobs: true } },
        reviewJobs: {
          take: 1,
          orderBy: { startedAt: 'desc' },
          select: {
            id: true,
            prNumber: true,
            status: true,
            startedAt: true,
            updatedAt: true,
          },
        },
      },
    });

    return repos.map((repo) => ({
      id: repo.id.toString(),
      fullName: repo.fullName,
      installationId: repo.installationId.toString(),
      indexingStatus: repo.indexingStatus,
      totalReviews: repo._count.reviewJobs,
      latestJob: repo.reviewJobs[0] ?? null,
    }));
  }

  static async findRepositoryById(repoId: bigint) {
    const repo = await prisma.repository.findUnique({
      where: { id: repoId },
      include: {
        _count: { select: { reviewJobs: true } },
      },
    });
    if (!repo) return null;

    return {
      id: repo.id.toString(),
      fullName: repo.fullName,
      installationId: repo.installationId.toString(),
      indexingStatus: repo.indexingStatus,
      totalReviews: repo._count.reviewJobs,
    };
  }

  static async resetJobForRetry(id: string) {
    const updated = await prisma.reviewJob.update({
      where: { id },
      data: {
        status: 'CREATED',
        failReason: null,
      },
      include: { repository: true },
    });

    return {
      ...updated,
      repoId: updated.repoId.toString(),
      installationId: updated.installationId.toString(),
      repository: {
        ...updated.repository,
        id: updated.repository.id.toString(),
        installationId: updated.repository.installationId.toString(),
      },
    };
  }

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
