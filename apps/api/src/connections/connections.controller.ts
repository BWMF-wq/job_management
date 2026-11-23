import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard, AuthenticatedRequest } from '../auth/auth.guard'
import { ConnectionsService } from './connections.service'
import { CreateConnectionDto, UpdateConnectionDto } from './dto'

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

  @Patch(':id')
  async update(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: UpdateConnectionDto) {
    return { connection: await this.connections.updateCredential(request.user!.id, id, body.credential) }
  }

  @Post(':id/check')
  async check(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.connections.check(request.user!.id, id)
  }
}
