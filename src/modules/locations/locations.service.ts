import { ForbiddenException, Injectable } from '@nestjs/common';
import { LocationPing, UserLocation } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { PLAN_LIVE_STATUSES, isPlanLive } from '../plans/plans.constants';
import { PlansService } from '../plans/plans.service';
import { RecordLocationDto } from './dto/record-location.dto';
import { QueryTrailDto } from './dto/query-trail.dto';

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly plansService: PlansService,
  ) {}

  /**
   * The single point where a position leaves the server. The latest fix is
   * always stored, but it is only ever broadcast to the watchers of a plan
   * that is currently live — which is what makes sharing per-plan rather than
   * a standing grant to all your connections.
   */
  async recordLocation(
    userId: string,
    dto: RecordLocationDto,
  ): Promise<{ location: UserLocation; broadcastPlanIds: string[] }> {
    const recordedAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();

    const location = await this.prisma.userLocation.upsert({
      where: { userId },
      create: {
        userId,
        lat: dto.lat,
        lng: dto.lng,
        accuracy: dto.accuracy,
        speed: dto.speed,
        heading: dto.heading,
        recordedAt,
      },
      update: {
        lat: dto.lat,
        lng: dto.lng,
        accuracy: dto.accuracy,
        speed: dto.speed,
        heading: dto.heading,
        recordedAt,
      },
    });

    const livePlans = await this.prisma.plan.findMany({
      where: { ownerId: userId, status: { in: PLAN_LIVE_STATUSES } },
      select: { id: true, watchers: { select: { userId: true } } },
    });

    if (!livePlans.length) {
      return { location, broadcastPlanIds: [] };
    }

    await this.prisma.locationPing.createMany({
      data: livePlans.map((plan) => ({
        planId: plan.id,
        userId,
        lat: dto.lat,
        lng: dto.lng,
        accuracy: dto.accuracy,
        recordedAt,
      })),
    });

    for (const plan of livePlans) {
      this.realtimeGateway.emitToUsers(
        plan.watchers.map((watcher) => watcher.userId),
        'location:update',
        {
          planId: plan.id,
          userId,
          lat: dto.lat,
          lng: dto.lng,
          accuracy: dto.accuracy ?? null,
          speed: dto.speed ?? null,
          heading: dto.heading ?? null,
          recordedAt: recordedAt.toISOString(),
        },
      );
    }

    return { location, broadcastPlanIds: livePlans.map((plan) => plan.id) };
  }

  /** Where the plan owner is right now. Live plans only. */
  async getCurrentForPlan(
    planId: string,
    viewerId: string,
  ): Promise<UserLocation | null> {
    const plan = await this.plansService.findByIdForViewer(planId, viewerId);

    if (!isPlanLive(plan.status)) {
      throw new ForbiddenException('This plan is not currently running');
    }

    return this.prisma.userLocation.findUnique({
      where: { userId: plan.ownerId },
    });
  }

  /**
   * The route travelled. The owner can review their own trips whenever;
   * watchers only see it while the trip is actually running.
   */
  async getTrailForPlan(
    planId: string,
    viewerId: string,
    query: QueryTrailDto,
  ): Promise<LocationPing[]> {
    const plan = await this.plansService.findByIdForViewer(planId, viewerId);
    const isOwner = plan.ownerId === viewerId;

    if (!isOwner && !isPlanLive(plan.status)) {
      throw new ForbiddenException('This plan is not currently running');
    }

    return this.prisma.locationPing.findMany({
      where: { planId },
      orderBy: { recordedAt: 'asc' },
      take: query.limit ?? 200,
    });
  }

  /** A user's own latest fix, whether or not a plan is running. */
  getMyLocation(userId: string): Promise<UserLocation | null> {
    return this.prisma.userLocation.findUnique({ where: { userId } });
  }
}
