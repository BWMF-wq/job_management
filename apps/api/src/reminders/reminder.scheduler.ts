import { Injectable } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { ReminderService } from './reminder.service'

@Injectable()
export class ReminderScheduler {
  constructor(private readonly reminderService: ReminderService) {}

  @Cron('* * * * *')
  async run() {
    await this.reminderService.scanDueReminders()
  }
}
