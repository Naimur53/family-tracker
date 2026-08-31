import { Injectable, NotFoundException } from '@nestjs/common';
import { Notification, NotificationType, Prisma } from '@prisma/client';
import {
  buildMeta,
  calculatePagination,
  PaginationMeta,
} from '../../common/utils/pagination';
import { OneSignalService } from '../../push/onesignal.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { QueryNotificationsDto } from './dto/query-notifications.dto';

const SORTABLE_FIELDS = ['createdAt'] as const;

export interface DispatchInput {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly oneSignal: OneSignalService,
  ) {}

  /**
   * The single fan-out point for the whole app: persist, push over the socket,
   * then hand off to OneSignal. Features call this and nothing else, so adding
   * or swapping a channel later touches only this method.
   */
  async dispatch(userIds: string[], input: DispatchInput): Promise<void> {
    const recipients = [...new Set(userIds)].filter(Boolean);

    if (!recipients.length) {
      return;
    }

    await this.prisma.notification.createMany({
      data: recipients.map((userId) => ({
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: (input.data ?? {}) as Prisma.InputJsonValue,
      })),
    });

    this.realtimeGateway.emitToUsers(recipients, 'notification:new', {
      type: input.type,
      title: input.title,
      body: input.body,
      data: input.data ?? {},
      createdAt: new Date().toISOString(),
    });

    // Best effort by contract — OneSignalService swallows its own failures.
    await this.oneSignal.send(recipients, {
      title: input.title,
      body: input.body,
      data: { type: input.type, ...(input.data ?? {}) },
    });
  }

  async findMine(
    userId: string,
    query: QueryNotificationsDto,
  ): Promise<{ meta: PaginationMeta; data: Notification[] }> {
    const { skip, take, page, limit, orderBy } = calculatePagination(
      query,
      SORTABLE_FIELDS,
    );

    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(query.isRead !== undefined && { isRead: query.isRead }),
      ...(query.type !== undefined && { type: query.type }),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, orderBy, skip, take }),
      this.prisma.notification.count({ where }),
    ]);

    return { meta: buildMeta(total, page, limit), data };
  }

  countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, isRead: false },
    });
  }

  async markRead(userId: string, id: string): Promise<Notification> {
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    if (notification.isRead) {
      return notification;
    }

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return { updated: count };
  }
}
