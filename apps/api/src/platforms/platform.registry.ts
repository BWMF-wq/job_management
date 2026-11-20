import { Injectable } from '@nestjs/common'
import type { PlatformCode } from '@deadline/contracts'
import type {
  PlatformAdapter,
  PlatformAdapterFactory,
  PlatformConnectionContext,
} from './platform.adapter'

@Injectable()
export class PlatformRegistry {
  private readonly factories = new Map<PlatformCode, PlatformAdapterFactory>()

  register(code: PlatformCode, factory: PlatformAdapterFactory): void {
    if (this.factories.has(code)) {
      throw new Error(`Platform ${code} is already registered`)
    }
    this.factories.set(code, factory)
  }

  create(context: PlatformConnectionContext): PlatformAdapter | undefined {
    if (typeof context?.userId !== 'string' || !context.userId.trim()) {
      throw new Error('userId must not be blank')
    }
    if (typeof context.connectionId !== 'string' || !context.connectionId.trim()) {
      throw new Error('connectionId must not be blank')
    }

    return this.factories.get(context.platform)?.(context)
  }

  supportedPlatforms(): readonly PlatformCode[] {
    return Object.freeze([...this.factories.keys()])
  }
}
