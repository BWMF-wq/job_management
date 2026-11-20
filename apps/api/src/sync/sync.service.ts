import { Injectable, Logger } from '@nestjs/common'
import type { SessionState } from '@deadline/contracts'
import type { PlatformConnectionContext } from '../platforms/platform.adapter'
import { PlatformRegistry } from '../platforms/platform.registry'

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name)

  constructor(private readonly registry: PlatformRegistry) {}

  async runOnce(): Promise<void> {
    // Platform support alone does not identify any user's configured connections.
    this.logger.debug('No connections configured; sync skipped')
  }

  async checkConnection(context: PlatformConnectionContext): Promise<SessionState> {
    const adapter = this.registry.create(context)
    return adapter ? adapter.checkSession() : 'unknown'
  }
}
