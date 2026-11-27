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
import { ChaoxingQrLogin } from '../platforms/chaoxing/qr-login'
import { ConnectionsService } from './connections.service'
import { CreateConnectionDto, UpdateConnectionDto } from './dto'

@Controller('connections')
@UseGuards(AuthGuard)
export class ConnectionsController {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly chaoxingQr: ChaoxingQrLogin,
  ) {}

  @Get()
  async list(@Req() request: AuthenticatedRequest) {
    return { connections: await this.connections.list(request.user!.id) }
  }

  /** Starts a 学习通 QR login; the image is shown in the page and scanned with the 学习通 App. */
  @Post('qr/chaoxing')
  async startChaoxingQr(@Req() request: AuthenticatedRequest) {
    return this.chaoxingQr.start(request.user!.id)
  }

  /** Polls a QR login. On confirmation the session is saved server-side; the cookie is never returned. */
  @Get('qr/chaoxing/:sessionId')
  async pollChaoxingQr(@Req() request: AuthenticatedRequest, @Param('sessionId') sessionId: string) {
    const userId = request.user!.id
    const result = await this.chaoxingQr.poll(userId, sessionId)
    if (result.state !== 'confirmed' || !result.cookie) {
      return { state: result.state, nickname: result.nickname, message: result.message }
    }
    const connection = await this.connections.saveSessionCookie(userId, 'chaoxing', result.cookie)
    return { state: 'confirmed', connection }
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
