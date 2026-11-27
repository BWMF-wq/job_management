import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { PrismaModule } from '../prisma/prisma.module'
import { HomeworksController } from './homeworks.controller'
import { HomeworksService } from './homeworks.service'

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [HomeworksController],
  providers: [HomeworksService],
})
export class HomeworksModule {}
