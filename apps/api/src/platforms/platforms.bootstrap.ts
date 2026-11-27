import { Injectable, OnModuleInit } from '@nestjs/common'
import { findLocalBrowser } from './browser-login'
import { ChaoxingAdapter } from './chaoxing/chaoxing.adapter'
import { createEducoderBrowserHttp } from './educoder/browser-http'
import { EducoderAdapter } from './educoder/educoder.adapter'
import { Icourse163Adapter } from './icourse163/icourse163.adapter'
import { PlatformRegistry } from './platform.registry'

/** Register every platform that has a real adapter. */
export function registerBuiltInPlatforms(registry: PlatformRegistry): void {
  registry.register('chaoxing', context => new ChaoxingAdapter(context))
  registry.register('icourse163', context => new Icourse163Adapter(context))
  // Educoder's list APIs need the page's own request signature, so read them through a headless browser when one exists.
  registry.register('educoder', (context) => {
    const executablePath = findLocalBrowser()
    return new EducoderAdapter(context, executablePath ? { http: createEducoderBrowserHttp({ executablePath }) } : {})
  })
}

@Injectable()
export class PlatformsBootstrap implements OnModuleInit {
  constructor(private readonly registry: PlatformRegistry) {}

  onModuleInit(): void {
    registerBuiltInPlatforms(this.registry)
  }
}
