import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { User, UserRole } from '@prisma/client';
import { JwtConfig } from '../../config/configuration';
import { JwtPayload } from '../../common/types/jwt-payload.type';
import { PrismaService } from '../../prisma/prisma.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

interface TokenSubject {
  id: string;
  email: string;
  role: UserRole;
}

@Injectable()
export class TokenService {
  private readonly jwtConfig: JwtConfig;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.jwtConfig = this.configService.getOrThrow<JwtConfig>('jwt');
  }

  signAccessToken(user: TokenSubject): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      type: 'access',
    };

    return this.jwtService.sign(payload, {
      secret: this.jwtConfig.accessSecret,
      expiresIn: this.jwtConfig.accessExpiresIn as JwtSignOptions['expiresIn'],
    });
  }

  signRefreshToken(user: TokenSubject): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      type: 'refresh',
    };

    return this.jwtService.sign(payload, {
      secret: this.jwtConfig.refreshSecret,
      expiresIn: this.jwtConfig.refreshExpiresIn as JwtSignOptions['expiresIn'],
    });
  }

  issueTokenPair(user: TokenSubject): TokenPair {
    return {
      accessToken: this.signAccessToken(user),
      refreshToken: this.signRefreshToken(user),
    };
  }

  /**
   * Exchanges a refresh token for a fresh access token.
   *
   * The user is re-read from the database on every call. That is the whole
   * point: refresh tokens live for a year, so without this a blocked or
   * deleted account could keep minting access tokens indefinitely.
   */
  async refreshAccessToken(refreshToken: string): Promise<TokenPair> {
    let payload: JwtPayload;

    try {
      payload = this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: this.jwtConfig.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid token type');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    this.assertUsable(user);

    return this.issueTokenPair(user);
  }

  /** Shared account-state checks used by both refresh and JwtStrategy. */
  assertUsable(user: User | null): asserts user is User {
    if (!user || user.isDeleted) {
      throw new UnauthorizedException('User not found');
    }
    if (user.isBlocked) {
      throw new ForbiddenException('You are already blocked');
    }
  }
}
