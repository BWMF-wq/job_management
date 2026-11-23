import { Module } from '@nestjs/common'
import { PlatformsModule } from '../platforms/platforms.module'
import { SyncService } from './sync.service'

@Module({
  imports: [PlatformsModule],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
