import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { SyncJobsService } from './sync-jobs.service'

@Injectable()
export class SyncJobsScheduler {
  private readonly logger = new Logger(SyncJobsScheduler.name)

  constructor(private readonly jobs: SyncJobsService) {}

  @Cron('*/15 * * * *')
  async run() {
    try {
      const count = await this.jobs.runAll()
      if (count === 0) this.logger.debug('No connections on supported platforms; scheduled sync skipped')
    } catch (cause) {
      this.logger.error(`Scheduled sync failed: ${cause instanceof Error ? cause.message : String(cause)}`)
    }
  }
}
