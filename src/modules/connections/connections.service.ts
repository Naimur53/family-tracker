import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Connection,
  ConnectionStatus,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  buildMeta,
  calculatePagination,
  PaginationMeta,
} from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ConnectionUser,
  ConnectionWithUsers,
  connectionInclude,
  connectionUserSelect,
} from './connections.select';
import { CreateConnectionRequestDto } from './dto/create-connection-request.dto';
import { RespondConnectionDto } from './dto/respond-connection.dto';
import { SearchUsersDto } from './dto/search-users.dto';

const SORTABLE_FIELDS = ['createdAt', 'updatedAt'] as const;

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * A connection is between an unordered pair, but rows store a direction.
   * Sorting the two ids into one key lets a unique index enforce "at most one
   * relationship per pair" no matter who asked first.
   */
  private pairKey(a: string, b: string): string {
    return [a, b].sort().join(':');
  }

  async searchUsers(
    userId: string,
    query: SearchUsersDto,
  ): Promise<{ meta: PaginationMeta; data: ConnectionUser[] }> {
    const { skip, take, page, limit } = calculatePagination(
      query,
      ['name', 'email', 'createdAt'],
      'name',
    );

    // Anyone already linked to me — in either direction, at any status — is
    // hidden, so the search only ever offers people I can actually add.
    const linked = await this.prisma.connection.findMany({
      where: {
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      select: { requesterId: true, addresseeId: true },
    });

    const excludedIds = new Set<string>([userId]);
    for (const row of linked) {
      excludedIds.add(row.requesterId);
      excludedIds.add(row.addresseeId);
    }

    const where: Prisma.UserWhereInput = {
      isDeleted: false,
      isBlocked: false,
      id: { notIn: [...excludedIds] },
      OR: [
        { name: { contains: query.searchTerm, mode: 'insensitive' } },
        { email: { contains: query.searchTerm, mode: 'insensitive' } },
      ],
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: connectionUserSelect,
        orderBy: { name: 'asc' },
        skip,
        take,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { meta: buildMeta(total, page, limit), data };
  }

  async sendRequest(
    requesterId: string,
    dto: CreateConnectionRequestDto,
  ): Promise<ConnectionWithUsers> {
    const { addresseeId } = dto;

    if (requesterId === addresseeId) {
      throw new BadRequestException('You cannot connect with yourself');
    }

    const addressee = await this.prisma.user.findUnique({
      where: { id: addresseeId },
      select: { id: true, isDeleted: true, isBlocked: true },
    });

    if (!addressee || addressee.isDeleted) {
      throw new NotFoundException('User not found');
    }
    if (addressee.isBlocked) {
      throw new BadRequestException('This account is not available');
    }

    const pairKey = this.pairKey(requesterId, addresseeId);
    const existing = await this.prisma.connection.findUnique({
      where: { pairKey },
    });

    if (existing?.status === ConnectionStatus.accepted) {
      throw new ConflictException('You are already connected');
    }
    if (existing?.status === ConnectionStatus.pending) {
      throw new ConflictException('A request is already pending');
    }

    // A rejected pair may be tried again. The unique pairKey means there is a
    // row to reuse, so re-point it rather than inserting a second one.
    const connection = existing
      ? await this.prisma.connection.update({
          where: { pairKey },
          data: {
            requesterId,
            addresseeId,
            status: ConnectionStatus.pending,
            respondedAt: null,
          },
          include: connectionInclude,
        })
      : await this.prisma.connection.create({
          data: { requesterId, addresseeId, pairKey },
          include: connectionInclude,
        });

    await this.notificationsService.dispatch([addresseeId], {
      type: NotificationType.connection_request,
      title: 'New connection request',
      body: `${connection.requester.name} wants to connect with you`,
      data: { connectionId: connection.id, requesterId },
    });

    return connection;
  }

  async respond(
    userId: string,
    connectionId: string,
    dto: RespondConnectionDto,
  ): Promise<ConnectionWithUsers> {
    const connection = await this.prisma.connection.findUnique({
      where: { id: connectionId },
      include: connectionInclude,
    });

    if (!connection) {
      throw new NotFoundException('Connection request not found');
    }
    if (connection.addresseeId !== userId) {
      throw new ForbiddenException('Only the recipient can respond');
    }
    if (connection.status !== ConnectionStatus.pending) {
      throw new BadRequestException('This request has already been answered');
    }

    const updated = await this.prisma.connection.update({
      where: { id: connectionId },
      data: {
        status: dto.accept
          ? ConnectionStatus.accepted
          : ConnectionStatus.rejected,
        respondedAt: new Date(),
      },
      include: connectionInclude,
    });

    // A rejection is deliberately silent — telling someone they were turned
    // down adds nothing but friction.
    if (dto.accept) {
      await this.notificationsService.dispatch([connection.requesterId], {
        type: NotificationType.connection_accepted,
        title: 'Connection accepted',
        body: `${updated.addressee.name} accepted your request`,
        data: { connectionId: updated.id, userId },
      });
    }

    return updated;
  }

  async cancelRequest(userId: string, connectionId: string): Promise<void> {
    const connection = await this.prisma.connection.findUnique({
      where: { id: connectionId },
    });

    if (!connection) {
      throw new NotFoundException('Connection request not found');
    }
    if (connection.requesterId !== userId) {
      throw new ForbiddenException('Only the sender can cancel this request');
    }
    if (connection.status !== ConnectionStatus.pending) {
      throw new BadRequestException('This request is no longer pending');
    }

    await this.prisma.connection.delete({ where: { id: connectionId } });
  }

  async remove(userId: string, connectionId: string): Promise<void> {
    const connection = await this.prisma.connection.findUnique({
      where: { id: connectionId },
    });

    if (!connection) {
      throw new NotFoundException('Connection not found');
    }
    if (
      connection.requesterId !== userId &&
      connection.addresseeId !== userId
    ) {
      throw new ForbiddenException('This is not your connection');
    }

    await this.prisma.connection.delete({ where: { id: connectionId } });
  }

  listRequests(
    userId: string,
    direction: 'incoming' | 'outgoing',
  ): Promise<ConnectionWithUsers[]> {
    return this.prisma.connection.findMany({
      where: {
        status: ConnectionStatus.pending,
        ...(direction === 'incoming'
          ? { addresseeId: userId }
          : { requesterId: userId }),
      },
      include: connectionInclude,
      orderBy: { createdAt: 'desc' },
    });
  }

  async listAccepted(
    userId: string,
    query: PaginationDto,
  ): Promise<{ meta: PaginationMeta; data: ConnectionWithUsers[] }> {
    const { skip, take, page, limit, orderBy } = calculatePagination(
      query,
      SORTABLE_FIELDS,
    );

    const where: Prisma.ConnectionWhereInput = {
      status: ConnectionStatus.accepted,
      OR: [{ requesterId: userId }, { addresseeId: userId }],
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.connection.findMany({
        where,
        include: connectionInclude,
        orderBy,
        skip,
        take,
      }),
      this.prisma.connection.count({ where }),
    ]);

    return { meta: buildMeta(total, page, limit), data };
  }

  /** True when the two users have an accepted connection. */
  async areConnected(a: string, b: string): Promise<boolean> {
    const connection = await this.prisma.connection.findUnique({
      where: { pairKey: this.pairKey(a, b) },
      select: { status: true },
    });

    return connection?.status === ConnectionStatus.accepted;
  }

  /**
   * Bulk variant used when validating a plan's watcher list — one query
   * instead of one per watcher.
   */
  async filterConnected(
    userId: string,
    candidateIds: string[],
  ): Promise<Set<string>> {
    if (!candidateIds.length) {
      return new Set();
    }

    const rows = await this.prisma.connection.findMany({
      where: {
        status: ConnectionStatus.accepted,
        pairKey: { in: candidateIds.map((id) => this.pairKey(userId, id)) },
      },
      select: { requesterId: true, addresseeId: true },
    });

    return new Set(
      rows.map((row) =>
        row.requesterId === userId ? row.addresseeId : row.requesterId,
      ),
    );
  }

  async assertConnected(userId: string, otherId: string): Promise<Connection> {
    const connection = await this.prisma.connection.findUnique({
      where: { pairKey: this.pairKey(userId, otherId) },
    });

    if (!connection || connection.status !== ConnectionStatus.accepted) {
      throw new BadRequestException(
        'You can only share with people you are connected to',
      );
    }

    return connection;
  }
}
