import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

export interface AuthenticatedRequest {
  headers: Record<string, string | string[] | undefined>
  user?: { id: string; email: string; createdAt: Date }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const rawHeader = request.headers['authorization']
    const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : ''
    if (!token) throw new UnauthorizedException('Missing or invalid bearer token')

    const session = await this.prisma.authSession.findUnique({
      where: { token },
      include: { user: true },
    })
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Invalid or expired token')
    }

    request.user = {
      id: session.user.id,
      email: session.user.email,
      createdAt: session.user.createdAt,
    }
    return true
  }
}
