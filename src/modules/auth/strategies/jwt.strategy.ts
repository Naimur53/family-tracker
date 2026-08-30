import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtConfig } from '../../../config/configuration';
import {
  AuthenticatedUser,
  JwtPayload,
} from '../../../common/types/jwt-payload.type';
import { PrismaService } from '../../../prisma/prisma.service';
import { TokenService } from '../token.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<JwtConfig>('jwt').accessSecret,
    });
  }

  /**
   * Runs on every authenticated request. The database read is deliberate:
   * it is what makes a block or a delete take effect immediately instead of
   * waiting out the access token's lifetime.
   */
  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Invalid token type');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    // Throws UnauthorizedException when missing/deleted,
    // ForbiddenException('You are already blocked') when blocked.
    this.tokenService.assertUsable(user);

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
      isBlocked: user.isBlocked,
      isDeleted: user.isDeleted,
    };
  }
}
