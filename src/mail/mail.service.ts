import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { MailConfig } from '../config/configuration';

interface Recipients {
  to: string;
  multi?: string[];
}

interface MailContent {
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(private readonly configService: ConfigService) {
    const mail = this.configService.getOrThrow<MailConfig>('mail');

    // Built once at boot — creating a transport per send reopens the SMTP
    // connection every time and is what makes bulk sends crawl.
    this.transporter = createTransport({
      host: mail.host,
      port: mail.port,
      secure: mail.secure,
      auth: {
        user: mail.user,
        pass: mail.pass,
      },
    });

    this.from = `${mail.fromName} <${mail.user}>`;
  }

  /**
   * Signature intentionally matches the project's previous standalone helper,
   * so swapping the provider (Resend) later is a change inside this method only.
   */
  async sendEmail(
    { to, multi }: Recipients,
    { subject, html, text }: MailContent,
  ): Promise<void> {
    const recipients = multi?.length ? multi : [to];

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: recipients,
        subject,
        html,
        text: text ?? '',
      });
    } catch (error) {
      this.logger.error(
        `Failed to send "${subject}" to ${recipients.join(', ')}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new BadRequestException(
        'Sorry sending email is not available this time',
      );
    }
  }
}

/*
 * Resend migration path — drop this in as the body of sendEmail() and swap
 * MAIL_* env vars for RESEND_API_KEY / RESEND_EMAIL:
 *
 * const resend = new Resend(config.resendApiKey);
 * const { data, error } = await resend.emails.send({
 *   from: `Family Tracker <${config.resendEmail}>`,
 *   to: recipients,
 *   subject,
 *   html,
 *   text: text ?? '',
 * });
 * if (error) {
 *   throw new BadRequestException(error.message);
 * }
 * return data;
 */
