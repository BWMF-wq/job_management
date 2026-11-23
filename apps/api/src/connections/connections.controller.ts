import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard, AuthenticatedRequest } from '../auth/auth.guard'
import { ConnectionsService } from './connections.service'
import { CreateConnectionDto } from './dto'

@Controller('connections')
@UseGuards(AuthGuard)
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  async list(@Req() request: AuthenticatedRequest) {
    return { connections: await this.connections.list(request.user!.id) }
  }

  @Post()
  async create(@Req() request: AuthenticatedRequest, @Body() body: CreateConnectionDto) {
    return { connection: await this.connections.create(request.user!.id, body.platform, body.credential) }
  }

  @Delete(':id')
  async remove(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    await this.connections.remove(request.user!.id, id)
    return { ok: true }
  }

  @Post(':id/check')
  async check(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.connections.check(request.user!.id, id)
  }
}
