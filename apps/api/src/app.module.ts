import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'
import { AppController } from './app.controller'
import { AuthModule } from './auth/auth.module'
import { ConnectionsModule } from './connections/connections.module'
import configuration from './config/configuration'
import { HomeworksModule } from './homeworks/homeworks.module'
import { MailModule } from './mail/mail.module'
import { PlatformsModule } from './platforms/platforms.module'
import { PrismaModule } from './prisma/prisma.module'
import { RemindersModule } from './reminders/reminders.module'
import { SyncModule } from './sync/sync.module'
import { SyncJobsModule } from './sync-jobs/sync-jobs.module'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['../../.env', '.env'],
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    PlatformsModule,
    MailModule,
    SyncModule,
    RemindersModule,
    ConnectionsModule,
    SyncJobsModule,
    HomeworksModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
