import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { hashPassword, newToken, verifyPassword } from './crypto.util'

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface UserView {
  id: string
  email: string
  createdAt: Date
}

function toUserView(user: { id: string; email: string; createdAt: Date }): UserView {
  return { id: user.id, email: user.email, createdAt: user.createdAt }
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(email: string, password: string): Promise<{ token: string; user: UserView }> {
    const existing = await this.prisma.user.findUnique({ where: { email } })
    if (existing) throw new ConflictException('Email is already registered')

    const user = await this.prisma.user.create({
      data: { email, passwordHash: hashPassword(password) },
    })
    return { token: await this.issueSession(user.id), user: toUserView(user) }
  }

  async login(email: string, password: string): Promise<{ token: string; user: UserView }> {
    const user = await this.prisma.user.findUnique({ where: { email } })
    if (!user?.passwordHash || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid credentials')
    }
    return { token: await this.issueSession(user.id), user: toUserView(user) }
  }

  async me(userId: string): Promise<UserView> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!user) throw new UnauthorizedException('Invalid or expired token')
    return toUserView(user)
  }

  private async issueSession(userId: string): Promise<string> {
    const token = newToken()
    await this.prisma.authSession.create({
      data: {
        token,
        userId,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    })
    return token
  }
}
