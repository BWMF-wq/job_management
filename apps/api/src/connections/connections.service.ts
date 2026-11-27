import { Injectable, NotFoundException } from '@nestjs/common'
import type { PlatformCode, SessionState } from '@deadline/contracts'
import { PrismaService } from '../prisma/prisma.service'
import { SyncService } from '../sync/sync.service'
import { decryptCredential, encryptCredential } from '../auth/crypto.util'

export interface ConnectionView {
  id: string
  platform: string
  sessionStatus: string
  lastSyncedAt: Date | null
  createdAt: Date
}

function toView(connection: {
  id: string
  platform: string
  sessionStatus: string
  lastSyncedAt: Date | null
  createdAt: Date
}): ConnectionView {
  return {
    id: connection.id,
    platform: connection.platform,
    sessionStatus: connection.sessionStatus,
    lastSyncedAt: connection.lastSyncedAt,
    createdAt: connection.createdAt,
  }
}

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: SyncService,
  ) {}

  async list(userId: string): Promise<ConnectionView[]> {
    const connections = await this.prisma.platformConnection.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    })
    return connections.map(toView)
  }

  async create(
    userId: string,
    platform: PlatformCode,
    credential: string,
  ): Promise<ConnectionView> {
    const connection = await this.prisma.platformConnection.create({
      data: {
        userId,
        platform,
        encryptedCredential: encryptCredential(credential),
        sessionStatus: 'unknown',
      },
    })
    return toView(connection)
  }

  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.platformConnection.deleteMany({
      where: { id, userId },
    })
    if (result.count === 0) throw new NotFoundException('Connection not found')
  }

  /** Replaces the stored credential; the old session state no longer applies, so it resets to unknown. */
  async updateCredential(userId: string, id: string, credential: string): Promise<ConnectionView> {
    const connection = await this.prisma.platformConnection.findFirst({
      where: { id, userId },
    })
    if (!connection) throw new NotFoundException('Connection not found')
    const updated = await this.prisma.platformConnection.update({
      where: { id: connection.id },
      data: { encryptedCredential: encryptCredential(credential), sessionStatus: 'unknown' },
    })
    return toView(updated)
  }

  async check(userId: string, id: string): Promise<{ sessionStatus: SessionState }> {
    const connection = await this.prisma.platformConnection.findFirst({
      where: { id, userId },
    })
    if (!connection) throw new NotFoundException('Connection not found')

    const sessionStatus = await this.sync.checkConnection({
      userId,
      connectionId: connection.id,
      platform: connection.platform as PlatformCode,
      credential: connection.encryptedCredential
        ? decryptCredential(connection.encryptedCredential) ?? undefined
        : undefined,
    })
    await this.prisma.platformConnection.update({
      where: { id: connection.id },
      data: { sessionStatus },
    })
    return { sessionStatus }
  }

  /**
   * Stores a session cookie obtained by a login flow (e.g. QR scan): replaces the credential of the
   * user's existing connection for that platform, or creates one, then checks it right away.
   */
  async saveSessionCookie(
    userId: string,
    platform: PlatformCode,
    cookie: string,
  ): Promise<ConnectionView> {
    const existing = await this.prisma.platformConnection.findFirst({ where: { userId, platform } })
    const view = existing
      ? await this.updateCredential(userId, existing.id, cookie)
      : await this.create(userId, platform, cookie)
    const { sessionStatus } = await this.check(userId, view.id)
      .catch(() => ({ sessionStatus: 'unknown' as SessionState }))
    return { ...view, sessionStatus }
  }
}
