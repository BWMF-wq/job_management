import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'
import { AppController } from './app.controller'
import configuration from './config/configuration'
import { MailModule } from './mail/mail.module'
import { PlatformsModule } from './platforms/platforms.module'
import { PrismaModule } from './prisma/prisma.module'
import { RemindersModule } from './reminders/reminders.module'
import { SyncModule } from './sync/sync.module'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['../../.env', '.env'],
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    PlatformsModule,
    MailModule,
    SyncModule,
    RemindersModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
