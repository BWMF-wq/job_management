import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createTransport, type Transporter } from 'nodemailer'

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name)
  private transporter: Transporter | null = null

  constructor(private readonly config: ConfigService) {}

  async sendReminder(to: string, subject: string, text: string) {
    const host = this.config.get<string>('smtp.host')
    if (!host) {
      this.logger.warn('SMTP is not configured; reminder email skipped')
      return null
    }

    const from = this.config.get<string>('smtp.from')
    const info = await this.getTransporter().sendMail({ from, to, subject, text })
    return info.messageId
  }

  private getTransporter() {
    if (!this.transporter) {
      this.transporter = createTransport({
        host: this.config.get<string>('smtp.host'),
        port: this.config.get<number>('smtp.port'),
        secure: this.config.get<number>('smtp.port') === 465,
        auth: {
          user: this.config.get<string>('smtp.user'),
          pass: this.config.get<string>('smtp.pass'),
        },
      })
    }
    return this.transporter
  }
}
