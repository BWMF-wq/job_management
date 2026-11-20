import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class ReminderService {
  private readonly logger = new Logger(ReminderService.name)

  constructor(private readonly prisma: PrismaService) {}

  async scanDueReminders() {
    const due = await this.prisma.reminder.findMany({
      where: {
        status: 'pending',
        scheduledAt: { lte: new Date() },
      },
      take: 100,
    })

    if (due.length > 0) {
      this.logger.warn(`${due.length} due reminder(s) found; delivery is not wired yet`)
    }
  }
}
