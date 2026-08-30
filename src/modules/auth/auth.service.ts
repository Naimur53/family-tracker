import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpType, User, UserRole } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { SafeUser, userSelect } from '../users/users.select';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { SigninDto } from './dto/signin.dto';
import { SignupDto } from './dto/signup.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { OtpService } from './otp.service';
import { TokenPair, TokenService } from './token.service';

export interface AuthResult extends TokenPair {
  user: SafeUser;
}

/** Deliberately identical for "no such account" and "wrong password" so the
 *  endpoint cannot be used to discover which emails are registered. */
const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otpService: OtpService,
    private readonly tokenService: TokenService,
    private readonly configService: ConfigService,
  ) {}

  async signup(dto: SignupDto): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // A soft-deleted account cannot collide here — its email was renamed on
    // delete, which is exactly what frees the address for reuse.
    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const isAdmin = dto.email === this.configService.get<string>('adminEmail');
    const saltRounds = this.configService.get<number>('bcryptSaltRounds') ?? 12;

    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        password: await hash(dto.password, saltRounds),
        role: isAdmin ? UserRole.admin : UserRole.user,
        isEmailVerified: isAdmin,
        ...(dto.dob && { dob: new Date(dto.dob) }),
        ...(dto.address && { address: dto.address }),
        ...(dto.profileImgUrl && { profileImgUrl: dto.profileImgUrl }),
      },
      select: userSelect,
    });

    // The configured admin owns the mailbox already; no point verifying it.
    if (!isAdmin) {
      await this.otpService.issueQuietly({
        email: user.email,
        type: OtpType.signup,
        userId: user.id,
        name: user.name,
      });
    }

    return { user, ...this.tokenService.issueTokenPair(user) };
  }

  async signin(dto: SigninDto): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || user.isDeleted) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const passwordMatches = await compare(dto.password, user.password);

    if (!passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    // Checked after the password so the message is not a free signal that the
    // account exists.
    if (user.isBlocked) {
      throw new ForbiddenException('You are already blocked');
    }

    return {
      user: this.toSafeUser(user),
      ...this.tokenService.issueTokenPair(user),
    };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<SafeUser> {
    const user = await this.findActiveUser(dto.email);

    if (user.isEmailVerified) {
      throw new BadRequestException('This email is already verified');
    }

    await this.otpService.verify(dto.email, OtpType.signup, dto.code);

    return this.prisma.user.update({
      where: { id: user.id },
      data: { isEmailVerified: true },
      select: userSelect,
    });
  }

  async resendOtp(dto: ResendOtpDto): Promise<void> {
    const user = await this.findActiveUser(dto.email);

    if (dto.type === OtpType.signup && user.isEmailVerified) {
      throw new BadRequestException('This email is already verified');
    }

    await this.otpService.issue({
      email: user.email,
      type: dto.type,
      userId: user.id,
      name: user.name,
    });
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    const user = await this.findActiveUser(dto.email);

    await this.otpService.issue({
      email: user.email,
      type: OtpType.forgot_password,
      userId: user.id,
      name: user.name,
    });
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const user = await this.findActiveUser(dto.email);

    await this.otpService.verify(dto.email, OtpType.forgot_password, dto.code);

    const saltRounds = this.configService.get<number>('bcryptSaltRounds') ?? 12;

    await this.prisma.user.update({
      where: { id: user.id },
      data: { password: await hash(dto.newPassword, saltRounds) },
    });

    // Nothing pending should survive a successful reset.
    await this.otpService.clearFor(user.email);
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user || user.isDeleted) {
      throw new UnauthorizedException('User not found');
    }

    const matches = await compare(dto.oldPassword, user.password);

    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const saltRounds = this.configService.get<number>('bcryptSaltRounds') ?? 12;

    await this.prisma.user.update({
      where: { id: userId },
      data: { password: await hash(dto.newPassword, saltRounds) },
    });
  }

  refreshToken(refreshToken: string): Promise<TokenPair> {
    return this.tokenService.refreshAccessToken(refreshToken);
  }

  /** Looks up a usable account by email, rejecting deleted and blocked ones. */
  private async findActiveUser(email: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || user.isDeleted) {
      throw new BadRequestException('No account found for this email');
    }
    if (user.isBlocked) {
      throw new ForbiddenException('You are already blocked');
    }

    return user;
  }

  /** Drops the fields `userSelect` withholds, so no read path can leak them. */
  private toSafeUser(user: User): SafeUser {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password, originalEmail, ...safeUser } = user;
    return safeUser;
  }
}
