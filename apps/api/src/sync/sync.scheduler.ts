import { Injectable } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { SyncService } from './sync.service'

@Injectable()
export class SyncScheduler {
  constructor(private readonly syncService: SyncService) {}

  @Cron('*/15 * * * *')
  async run() {
    await this.syncService.runOnce()
  }
}
