import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import type { AuthenticatedUser } from '../../common/types/jwt-payload.type';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { SigninDto } from './dto/signin.dto';
import { SignupDto } from './dto/signup.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';

/** Tighter than the global limit: these endpoints send email or check secrets. */
const SENSITIVE_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
  ) {}

  @Public()
  @Post('signup')
  @Throttle(SENSITIVE_LIMIT)
  @ApiOperation({
    summary: 'Create an account, receive tokens and a verification code',
  })
  async signup(@Body() dto: SignupDto) {
    return {
      message: 'Account created successfully',
      data: await this.authService.signup(dto),
    };
  }

  @Public()
  @Post('signin')
  @HttpCode(HttpStatus.OK)
  @Throttle(SENSITIVE_LIMIT)
  @ApiOperation({ summary: 'Sign in and receive access + refresh tokens' })
  async signin(@Body() dto: SigninDto) {
    return {
      message: 'Signed in successfully',
      data: await this.authService.signin(dto),
    };
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @Throttle(SENSITIVE_LIMIT)
  @ApiOperation({ summary: 'Verify the signup code emailed to the user' })
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return {
      message: 'Email verified successfully',
      data: await this.authService.verifyOtp(dto),
    };
  }

  @Public()
  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  @Throttle(SENSITIVE_LIMIT)
  @ApiOperation({ summary: 'Invalidate previous codes and email a new one' })
  async resendOtp(@Body() dto: ResendOtpDto) {
    await this.authService.resendOtp(dto);
    return { message: 'A new code has been sent', data: null };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle(SENSITIVE_LIMIT)
  @ApiOperation({ summary: 'Email a password reset code' })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto);
    return { message: 'A reset code has been sent', data: null };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle(SENSITIVE_LIMIT)
  @ApiOperation({ summary: 'Set a new password using the emailed code' })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.authService.resetPassword(dto);
    return {
      message: 'Password reset successfully, please sign in',
      data: null,
    };
  }

  @Public()
  @Post('refresh-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange a refresh token for a new access token' })
  async refreshToken(@Body() dto: RefreshTokenDto) {
    return {
      message: 'Token refreshed successfully',
      data: await this.authService.refreshToken(dto.refreshToken),
    };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change your own password' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.authService.changePassword(userId, dto);
    return { message: 'Password changed successfully', data: null };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the signed-in user' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return {
      message: 'Profile retrieved successfully',
      data: await this.usersService.findById(user.id),
    };
  }
}
