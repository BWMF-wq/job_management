import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { PrismaModule } from '../prisma/prisma.module'
import { SyncModule } from '../sync/sync.module'
import { SyncJobsController } from './sync-jobs.controller'
import { SyncJobsScheduler } from './sync-jobs.scheduler'
import { SyncJobsService } from './sync-jobs.service'

@Module({
  imports: [PrismaModule, AuthModule, SyncModule],
  controllers: [SyncJobsController],
  providers: [SyncJobsService, SyncJobsScheduler],
})
export class SyncJobsModule {}
