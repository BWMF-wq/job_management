import { Injectable, OnModuleInit } from '@nestjs/common'
import { ChaoxingAdapter } from './chaoxing/chaoxing.adapter'
import { PlatformRegistry } from './platform.registry'

/** Register every platform that has a real adapter. */
export function registerBuiltInPlatforms(registry: PlatformRegistry): void {
  registry.register('chaoxing', context => new ChaoxingAdapter(context))
}

@Injectable()
export class PlatformsBootstrap implements OnModuleInit {
  constructor(private readonly registry: PlatformRegistry) {}

  onModuleInit(): void {
    registerBuiltInPlatforms(this.registry)
  }
}
