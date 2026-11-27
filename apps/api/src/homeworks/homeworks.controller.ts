import { Controller, Get, Req, UseGuards } from '@nestjs/common'
import { AuthGuard, AuthenticatedRequest } from '../auth/auth.guard'
import { HomeworksService } from './homeworks.service'

@Controller('homeworks')
@UseGuards(AuthGuard)
export class HomeworksController {
  constructor(private readonly homeworks: HomeworksService) {}

  @Get()
  async list(@Req() request: AuthenticatedRequest) {
    return { homeworks: await this.homeworks.list(request.user!.id) }
  }
}
