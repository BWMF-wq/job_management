import { Module } from '@nestjs/common'
import { PlatformsBootstrap } from './platforms.bootstrap'
import { PlatformRegistry } from './platform.registry'

@Module({
  providers: [PlatformRegistry, PlatformsBootstrap],
  exports: [PlatformRegistry],
})
export class PlatformsModule {}
