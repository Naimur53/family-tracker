import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, PlanStatus, Prisma } from '@prisma/client';
import {
  buildMeta,
  calculatePagination,
  PaginationMeta,
} from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { ConnectionsService } from '../connections/connections.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreatePlanDto } from './dto/create-plan.dto';
import { AddWatchersDto } from './dto/add-watchers.dto';
import { QueryPlansDto } from './dto/query-plans.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import {
  PLAN_LIVE_STATUSES,
  PlanWithWatchers,
  planWatcherInclude,
} from './plans.constants';

const SORTABLE_FIELDS = [
  'startTime',
  'expectedArrivalTime',
  'createdAt',
] as const;

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionsService: ConnectionsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(ownerId: string, dto: CreatePlanDto): Promise<PlanWithWatchers> {
    const startTime = new Date(dto.startTime);
    const expectedArrivalTime = new Date(dto.expectedArrivalTime);

    if (expectedArrivalTime <= startTime) {
      throw new BadRequestException(
        'Expected arrival time must be after the start time',
      );
    }
    if (expectedArrivalTime.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Expected arrival time must be in the future',
      );
    }

    const watcherIds = await this.validateWatchers(ownerId, dto.watcherIds);

    const plan = await this.prisma.plan.create({
      data: {
        ownerId,
        title: dto.title,
        note: dto.note,
        destinationAddress: dto.destinationAddress,
        destinationLat: dto.destinationLat,
        destinationLng: dto.destinationLng,
        startTime,
        expectedArrivalTime,
        watchers: { create: watcherIds.map((userId) => ({ userId })) },
      },
      include: planWatcherInclude,
    });

    await this.notifyWatchersOfShare(plan, watcherIds);

    return plan;
  }

  async findMine(
    ownerId: string,
    query: QueryPlansDto,
  ): Promise<{ meta: PaginationMeta; data: PlanWithWatchers[] }> {
    const where: Prisma.PlanWhereInput = {
      ownerId,
      ...(query.status && { status: query.status }),
    };

    return this.paginate(where, query);
  }

  async findWatching(
    userId: string,
    query: QueryPlansDto,
  ): Promise<{ meta: PaginationMeta; data: PlanWithWatchers[] }> {
    const where: Prisma.PlanWhereInput = {
      watchers: { some: { userId } },
      ...(query.status && { status: query.status }),
    };

    return this.paginate(where, query);
  }

  /** Readable by the owner or by anyone on the watcher list. */
  async findByIdForViewer(
    planId: string,
    viewerId: string,
  ): Promise<PlanWithWatchers> {
    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      include: planWatcherInclude,
    });

    if (!plan) {
      throw new NotFoundException('Plan not found');
    }

    const isOwner = plan.ownerId === viewerId;
    const isWatcher = plan.watchers.some(
      (watcher) => watcher.userId === viewerId,
    );

    if (!isOwner && !isWatcher) {
      throw new ForbiddenException('You do not have access to this plan');
    }

    return plan;
  }

  async update(
    ownerId: string,
    planId: string,
    dto: UpdatePlanDto,
  ): Promise<PlanWithWatchers> {
    const plan = await this.assertOwner(ownerId, planId);

    // Editing a trip that is already under way would move the goalposts for
    // everyone watching it.
    if (plan.status !== PlanStatus.pending) {
      throw new BadRequestException(
        'Only a plan that has not started can be edited',
      );
    }

    const startTime = dto.startTime ? new Date(dto.startTime) : plan.startTime;
    const expectedArrivalTime = dto.expectedArrivalTime
      ? new Date(dto.expectedArrivalTime)
      : plan.expectedArrivalTime;

    if (expectedArrivalTime <= startTime) {
      throw new BadRequestException(
        'Expected arrival time must be after the start time',
      );
    }

    return this.prisma.plan.update({
      where: { id: planId },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.note !== undefined && { note: dto.note }),
        ...(dto.destinationAddress !== undefined && {
          destinationAddress: dto.destinationAddress,
        }),
        ...(dto.destinationLat !== undefined && {
          destinationLat: dto.destinationLat,
        }),
        ...(dto.destinationLng !== undefined && {
          destinationLng: dto.destinationLng,
        }),
        ...(dto.startTime !== undefined && { startTime }),
        ...(dto.expectedArrivalTime !== undefined && { expectedArrivalTime }),
      },
      include: planWatcherInclude,
    });
  }

  async start(ownerId: string, planId: string): Promise<PlanWithWatchers> {
    const plan = await this.assertOwner(ownerId, planId);

    if (plan.status !== PlanStatus.pending) {
      throw new BadRequestException('This plan can no longer be started');
    }

    const updated = await this.prisma.plan.update({
      where: { id: planId },
      data: { status: PlanStatus.active, startedAt: new Date() },
      include: planWatcherInclude,
    });

    await this.announce(updated, {
      type: NotificationType.plan_started,
      title: 'Trip started',
      body: `${updated.owner.name} has started "${updated.title}"`,
    });

    return updated;
  }

  async markArrived(
    ownerId: string,
    planId: string,
  ): Promise<PlanWithWatchers> {
    const plan = await this.assertOwner(ownerId, planId);

    // `missed` is accepted here: arriving late still ends the trip properly.
    if (!PLAN_LIVE_STATUSES.includes(plan.status)) {
      throw new BadRequestException('This plan is not currently running');
    }

    const now = new Date();
    const updated = await this.prisma.plan.update({
      where: { id: planId },
      data: { status: PlanStatus.arrived, arrivedAt: now, endedAt: now },
      include: planWatcherInclude,
    });

    await this.announce(updated, {
      type: NotificationType.plan_arrived,
      title: 'Arrived safely',
      body: `${updated.owner.name} reached ${updated.destinationAddress}`,
    });

    return updated;
  }

  async cancel(ownerId: string, planId: string): Promise<PlanWithWatchers> {
    const plan = await this.assertOwner(ownerId, planId);

    if (
      plan.status !== PlanStatus.pending &&
      !PLAN_LIVE_STATUSES.includes(plan.status)
    ) {
      throw new BadRequestException('This plan has already finished');
    }

    const wasShared = plan.status !== PlanStatus.pending;
    const updated = await this.prisma.plan.update({
      where: { id: planId },
      data: { status: PlanStatus.cancelled, endedAt: new Date() },
      include: planWatcherInclude,
    });

    // Only worth telling watchers if they were actually following it.
    if (wasShared) {
      await this.announce(updated, {
        type: NotificationType.plan_cancelled,
        title: 'Trip cancelled',
        body: `${updated.owner.name} cancelled "${updated.title}"`,
      });
    }

    return updated;
  }

  async addWatchers(
    ownerId: string,
    planId: string,
    dto: AddWatchersDto,
  ): Promise<PlanWithWatchers> {
    const plan = await this.assertOwner(ownerId, planId);

    if (plan.endedAt) {
      throw new BadRequestException('This plan has already finished');
    }

    const watcherIds = await this.validateWatchers(ownerId, dto.userIds);

    await this.prisma.planWatcher.createMany({
      data: watcherIds.map((userId) => ({ planId, userId })),
      skipDuplicates: true,
    });

    const updated = await this.prisma.plan.findUniqueOrThrow({
      where: { id: planId },
      include: planWatcherInclude,
    });

    await this.notifyWatchersOfShare(updated, watcherIds);

    return updated;
  }

  async removeWatcher(
    ownerId: string,
    planId: string,
    watcherId: string,
  ): Promise<void> {
    await this.assertOwner(ownerId, planId);

    const { count } = await this.prisma.planWatcher.deleteMany({
      where: { planId, userId: watcherId },
    });

    if (!count) {
      throw new NotFoundException('That person is not watching this plan');
    }
  }

  private async paginate(
    where: Prisma.PlanWhereInput,
    query: QueryPlansDto,
  ): Promise<{ meta: PaginationMeta; data: PlanWithWatchers[] }> {
    const { skip, take, page, limit, orderBy } = calculatePagination(
      query,
      SORTABLE_FIELDS,
      'startTime',
    );

    const [data, total] = await this.prisma.$transaction([
      this.prisma.plan.findMany({
        where,
        include: planWatcherInclude,
        orderBy,
        skip,
        take,
      }),
      this.prisma.plan.count({ where }),
    ]);

    return { meta: buildMeta(total, page, limit), data };
  }

  private async assertOwner(ownerId: string, planId: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });

    if (!plan) {
      throw new NotFoundException('Plan not found');
    }
    if (plan.ownerId !== ownerId) {
      throw new ForbiddenException('This is not your plan');
    }

    return plan;
  }

  /**
   * Being connected is what makes someone pickable. One bulk query covers the
   * whole list rather than a round trip per watcher.
   */
  private async validateWatchers(
    ownerId: string,
    candidateIds: string[] | undefined,
  ): Promise<string[]> {
    const ids = [...new Set(candidateIds ?? [])].filter((id) => id !== ownerId);

    if (!ids.length) {
      return [];
    }

    const connected = await this.connectionsService.filterConnected(
      ownerId,
      ids,
    );
    const notConnected = ids.filter((id) => !connected.has(id));

    if (notConnected.length) {
      throw new BadRequestException(
        `You can only share with people you are connected to (${notConnected.join(', ')})`,
      );
    }

    return ids;
  }

  private notifyWatchersOfShare(
    plan: PlanWithWatchers,
    watcherIds: string[],
  ): Promise<void> {
    if (!watcherIds.length) {
      return Promise.resolve();
    }

    return this.notificationsService.dispatch(watcherIds, {
      type: NotificationType.plan_shared,
      title: 'A trip was shared with you',
      body: `${plan.owner.name} shared "${plan.title}" with you`,
      data: { planId: plan.id, ownerId: plan.ownerId },
    });
  }

  /** Notifies everyone attached to a plan: its watchers, not the owner. */
  private announce(
    plan: PlanWithWatchers,
    input: { type: NotificationType; title: string; body: string },
  ): Promise<void> {
    const watcherIds = plan.watchers.map((watcher) => watcher.userId);

    return this.notificationsService.dispatch(watcherIds, {
      ...input,
      data: { planId: plan.id, ownerId: plan.ownerId, status: plan.status },
    });
  }
}
