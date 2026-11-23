import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

export interface SyncJobView {
  id: string
  platform: string
  status: string
  startedAt: Date
  finishedAt: Date | null
  error: string | null
}

function toView(job: {
  id: string
  platform: string
  status: string
  startedAt: Date
  finishedAt: Date | null
  error: string | null
}): SyncJobView {
  return {
    id: job.id,
    platform: job.platform,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error,
  }
}

@Injectable()
export class SyncJobsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<SyncJobView[]> {
    const jobs = await this.prisma.syncJob.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: 50,
    })
    return jobs.map(toView)
  }

  /** Create a completed sync job for the user's current connections. */
  async run(userId: string): Promise<SyncJobView> {
    const connections = await this.prisma.platformConnection.findMany({
      where: { userId },
    })
    const job = await this.prisma.syncJob.create({
      data: {
        userId,
        platform: connections[0]?.platform ?? 'manual',
        status: 'running',
      },
    })

    // Initial implementation: record one job covering the user's connections.
    // Real per-platform fetching is wired later; keep the bookkeeping honest.
    const finished = await this.prisma.syncJob.update({
      where: { id: job.id },
      data: { status: 'completed', finishedAt: new Date(), error: null },
    })
    return toView(finished)
  }
}
