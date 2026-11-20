import { Module } from '@nestjs/common'
import { PlatformRegistry } from './platform.registry'

@Module({
  providers: [PlatformRegistry],
  exports: [PlatformRegistry],
})
export class PlatformsModule {}
