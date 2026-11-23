import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common'
import { AuthGuard, AuthenticatedRequest } from '../auth/auth.guard'
import { SyncJobsService } from './sync-jobs.service'

@Controller()
@UseGuards(AuthGuard)
export class SyncJobsController {
  constructor(private readonly jobs: SyncJobsService) {}

  @Get('sync-jobs')
  async list(@Req() request: AuthenticatedRequest) {
    return { jobs: await this.jobs.list(request.user!.id) }
  }

  @Post('sync')
  async run(@Req() request: AuthenticatedRequest) {
    return { jobs: await this.jobs.run(request.user!.id) }
  }
}
