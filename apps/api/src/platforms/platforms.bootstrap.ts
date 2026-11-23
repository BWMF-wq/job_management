import { Injectable, OnModuleInit } from '@nestjs/common'
import { ChaoxingAdapter } from './chaoxing/chaoxing.adapter'
import { EducoderAdapter } from './educoder/educoder.adapter'
import { Icourse163Adapter } from './icourse163/icourse163.adapter'
import { PlatformRegistry } from './platform.registry'

/** Register every platform that has a real adapter. */
export function registerBuiltInPlatforms(registry: PlatformRegistry): void {
  registry.register('chaoxing', context => new ChaoxingAdapter(context))
  registry.register('icourse163', context => new Icourse163Adapter(context))
  registry.register('educoder', context => new EducoderAdapter(context))
}

@Injectable()
export class PlatformsBootstrap implements OnModuleInit {
  constructor(private readonly registry: PlatformRegistry) {}

  onModuleInit(): void {
    registerBuiltInPlatforms(this.registry)
  }
}
