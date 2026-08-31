import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtConfig } from '../config/configuration';
import { JwtPayload } from '../common/types/jwt-payload.type';
import { TokenService } from '../modules/auth/token.service';
import { PrismaService } from '../prisma/prisma.service';

/** Room naming is the whole addressing scheme: one room per user. */
const userRoom = (userId: string): string => `user:${userId}`;

@WebSocketGateway({ cors: { origin: '*' } })
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
  ) {}

  /**
   * Gateways sit outside the HTTP pipeline, so the global JwtAuthGuard never
   * runs for them — the handshake has to authenticate on its own.
   */
  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);

      if (!token) {
        throw new Error('No access token supplied');
      }

      const { accessSecret } = this.configService.getOrThrow<JwtConfig>('jwt');
      const payload = this.jwtService.verify<JwtPayload>(token, {
        secret: accessSecret,
      });

      if (payload.type !== 'access') {
        throw new Error('Refresh tokens cannot open a socket');
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });

      // Same not-found / deleted / blocked rules as every HTTP request.
      this.tokenService.assertUsable(user);

      client.data.userId = user.id;
      await client.join(userRoom(user.id));
    } catch (error) {
      this.logger.warn(
        `Rejected socket ${client.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = client.data?.userId as string | undefined;
    if (userId) {
      this.logger.debug(`Socket closed for user ${userId}`);
    }
  }

  /** Fan-out helper used by notifications and location broadcasts. */
  emitToUsers(userIds: string[], event: string, payload: unknown): void {
    if (!userIds.length) {
      return;
    }

    this.server.to(userIds.map(userRoom)).emit(event, payload);
  }

  private extractToken(client: Socket): string | undefined {
    const fromAuth = client.handshake.auth?.token as string | undefined;

    if (fromAuth) {
      return fromAuth.replace(/^Bearer\s+/i, '');
    }

    const header = client.handshake.headers.authorization;

    return header?.replace(/^Bearer\s+/i, '');
  }
}
