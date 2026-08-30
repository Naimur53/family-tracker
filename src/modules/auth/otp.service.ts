import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Otp, OtpType } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { OtpConfig } from '../../config/configuration';
import { MailService } from '../../mail/mail.service';
import { otpEmailTemplate } from '../../mail/templates/otp.template';
import { PrismaService } from '../../prisma/prisma.service';

/** Same wording for "no code", "wrong code" and "expired code". Telling them
 *  apart would reveal whether an address has a pending OTP. */
const INVALID_CODE = 'Invalid or expired code';

const OTP_HASH_ROUNDS = 10;

interface IssueOptions {
  email: string;
  type: OtpType;
  userId?: string;
  name: string;
}

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly otpConfig: OtpConfig;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {
    this.otpConfig = this.configService.getOrThrow<OtpConfig>('otp');
  }

  /**
   * Generates a code, stores only its hash, and emails the plaintext.
   * Any code previously issued for the same (email, type) is invalidated first,
   * so only the newest one ever works.
   */
  async issue({ email, type, userId, name }: IssueOptions): Promise<void> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const codeHash = await hash(code, OTP_HASH_ROUNDS);
    const expiresAt = new Date(
      Date.now() + this.otpConfig.expiresMinutes * 60 * 1000,
    );

    await this.prisma.$transaction([
      this.prisma.otp.updateMany({
        where: { email, type, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.prisma.otp.create({
        data: { email, type, codeHash, expiresAt, userId },
      }),
    ]);

    const { subject, html, text } = otpEmailTemplate({
      name,
      code,
      type,
      expiresInMinutes: this.otpConfig.expiresMinutes,
    });

    await this.mailService.sendEmail({ to: email }, { subject, html, text });
  }

  /** Same as `issue`, but an SMTP failure is logged instead of thrown. Used on
   *  signup, where a dead mail server must not undo a created account. */
  async issueQuietly(options: IssueOptions): Promise<void> {
    try {
      await this.issue(options);
    } catch (error) {
      this.logger.error(
        `Could not deliver ${options.type} OTP to ${options.email}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Consumes the newest pending code. Throws unless it matches and is live. */
  async verify(email: string, type: OtpType, code: string): Promise<Otp> {
    const otp = await this.prisma.otp.findFirst({
      where: { email, type, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(INVALID_CODE);
    }

    if (otp.attempts >= this.otpConfig.maxAttempts) {
      throw new BadRequestException(
        'Too many attempts, please request a new code',
      );
    }

    const matches = await compare(code, otp.codeHash);

    if (!matches) {
      await this.prisma.otp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException(INVALID_CODE);
    }

    return this.prisma.otp.update({
      where: { id: otp.id },
      data: { consumedAt: new Date() },
    });
  }

  async clearFor(email: string): Promise<void> {
    await this.prisma.otp.deleteMany({ where: { email } });
  }
}
