import { Module } from '@nestjs/common'
import { PrismaModule } from '../prisma/prisma.module'
import { ReminderScheduler } from './reminder.scheduler'
import { ReminderService } from './reminder.service'

@Module({
  imports: [PrismaModule],
  providers: [ReminderService, ReminderScheduler],
})
export class RemindersModule {}
