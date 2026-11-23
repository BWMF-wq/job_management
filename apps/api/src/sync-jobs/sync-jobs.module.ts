import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { PrismaModule } from '../prisma/prisma.module'
import { SyncJobsController } from './sync-jobs.controller'
import { SyncJobsService } from './sync-jobs.service'

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [SyncJobsController],
  providers: [SyncJobsService],
})
export class SyncJobsModule {}
