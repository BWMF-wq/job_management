import { Injectable, Logger } from '@nestjs/common'
import type { PlatformCode } from '@deadline/contracts'
import type { PlatformConnection } from '@prisma/client'
import type { RawHomework } from '../common/homework.model'
import { decryptCredential } from '../auth/crypto.util'
import { PrismaService } from '../prisma/prisma.service'
import { SyncService, type SyncOutcome } from '../sync/sync.service'

export interface SyncJobView {
  id: string
  platform: string
  status: string
  startedAt: Date
  finishedAt: Date | null
  error: string | null
}

function toView(job: SyncJobView): SyncJobView {
  return {
    id: job.id,
    platform: job.platform,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error,
  }
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

@Injectable()
export class SyncJobsService {
  private readonly logger = new Logger(SyncJobsService.name)
  /** Connection IDs with a sync in flight; prevents overlapping manual and scheduled runs. */
  private readonly running = new Set<string>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: SyncService,
  ) {}

  async list(userId: string): Promise<SyncJobView[]> {
    const jobs = await this.prisma.syncJob.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: 50,
    })
    return jobs.map(toView)
  }

  /** Manual sync: one job per connection of this user, each with its real outcome. */
  async run(userId: string): Promise<SyncJobView[]> {
    const connections = await this.prisma.platformConnection.findMany({ where: { userId } })
    const jobs: SyncJobView[] = []
    for (const connection of connections) {
      if (this.running.has(connection.id)) continue
      jobs.push(await this.runConnection(connection))
    }
    return jobs
  }

  /** Scheduled sync: only connections whose platform has an adapter, so the log is not flooded with skips. */
  async runAll(): Promise<number> {
    const connections = await this.prisma.platformConnection.findMany({})
    let count = 0
    for (const connection of connections) {
      if (this.running.has(connection.id)) continue
      if (!this.sync.supports(connection.platform as PlatformCode)) continue
      await this.runConnection(connection)
      count += 1
    }
    return count
  }

  private async runConnection(connection: PlatformConnection): Promise<SyncJobView> {
    this.running.add(connection.id)
    const job = await this.prisma.syncJob.create({
      data: { userId: connection.userId, platform: connection.platform, status: 'running' },
    })
    try {
      let outcome = await this.fetch(connection)
      if (outcome.status === 'completed') {
        try {
          await this.saveHomeworks(connection, outcome.homeworks)
        } catch (cause) {
          outcome = { ...outcome, status: 'failed', error: `保存作业失败：${messageOf(cause)}` }
        }
      }

      const finishedAt = new Date()
      if (outcome.sessionStatus || outcome.status === 'completed') {
        await this.prisma.platformConnection.update({
          where: { id: connection.id },
          data: {
            ...(outcome.sessionStatus ? { sessionStatus: outcome.sessionStatus } : {}),
            ...(outcome.status === 'completed' ? { lastSyncedAt: finishedAt } : {}),
          },
        })
      }
      const finished = await this.prisma.syncJob.update({
        where: { id: job.id },
        data: { status: outcome.status, finishedAt, error: outcome.error },
      })
      return toView(finished)
    } catch (cause) {
      this.logger.error(`Sync job ${job.id} crashed: ${messageOf(cause)}`)
      const failed = await this.prisma.syncJob.update({
        where: { id: job.id },
        data: { status: 'failed', finishedAt: new Date(), error: `同步出错：${messageOf(cause)}` },
      })
      return toView(failed)
    } finally {
      this.running.delete(connection.id)
    }
  }

  private async fetch(connection: PlatformConnection): Promise<SyncOutcome> {
    const credential = connection.encryptedCredential
      ? decryptCredential(connection.encryptedCredential)
      : null
    if (connection.encryptedCredential && credential === null) {
      return { status: 'failed', sessionStatus: null, homeworks: [], error: '平台凭证无法解密，请重新添加连接' }
    }
    return this.sync.fetchConnection({
      userId: connection.userId,
      connectionId: connection.id,
      platform: connection.platform as PlatformCode,
      credential: credential ?? undefined,
    })
  }

  private async saveHomeworks(connection: PlatformConnection, homeworks: RawHomework[]): Promise<void> {
    const syncedAt = new Date()
    for (const item of homeworks) {
      const fields = {
        title: item.title,
        courseKey: item.courseKey ?? null,
        deadlineUtc: item.deadlineUtc ?? null,
        status: item.status ?? 'unknown',
        score: item.score ?? null,
        sourceUrl: item.sourceUrl ?? null,
        rawJson: item.raw === undefined ? null : JSON.stringify(item.raw),
        syncedAt,
      }
      await this.prisma.homework.upsert({
        where: {
          userId_platform_externalId: {
            userId: connection.userId,
            platform: connection.platform,
            externalId: item.externalId,
          },
        },
        create: {
          userId: connection.userId,
          platform: connection.platform,
          externalId: item.externalId,
          ...fields,
        },
        update: { ...fields, version: { increment: 1 } },
      })
    }
  }
}
