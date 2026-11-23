import { Module } from '@nestjs/common'
import { PlatformsModule } from '../platforms/platforms.module'
import { SyncScheduler } from './sync.scheduler'
import { SyncService } from './sync.service'

@Module({
  imports: [PlatformsModule],
  providers: [SyncService, SyncScheduler],
  exports: [SyncService],
})
export class SyncModule {}
