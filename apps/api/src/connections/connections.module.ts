import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { PrismaModule } from '../prisma/prisma.module'
import { SyncModule } from '../sync/sync.module'
import { ChaoxingQrLogin } from '../platforms/chaoxing/qr-login'
import { ConnectionsController } from './connections.controller'
import { ConnectionsService } from './connections.service'

@Module({
  imports: [PrismaModule, AuthModule, SyncModule],
  controllers: [ConnectionsController],
  providers: [ConnectionsService, { provide: ChaoxingQrLogin, useFactory: () => new ChaoxingQrLogin() }],
  exports: [ConnectionsService],
})
export class ConnectionsModule {}
