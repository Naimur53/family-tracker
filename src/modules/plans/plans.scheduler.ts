import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationType, PlanStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { planWatcherInclude } from './plans.constants';

/**
 * Every pass below is guarded by its own timestamp column, so a restart, a
 * slow tick or two overlapping runs can never notify the same person twice.
 */
@Injectable()
export class PlansSchedulerService {
  private readonly logger = new Logger(PlansSchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    const now = new Date();

    await this.sendStartReminders(now);
    await this.flagMissedPlans(now);
    await this.expireUnstartedPlans(now);
  }

  /** At startTime, ask the owner whether they are setting off. */
  private async sendStartReminders(now: Date): Promise<void> {
    const due = await this.prisma.plan.findMany({
      where: {
        status: PlanStatus.pending,
        startTime: { lte: now },
        expectedArrivalTime: { gt: now },
        startReminderSentAt: null,
      },
      include: planWatcherInclude,
    });

    for (const plan of due) {
      // Claim the plan first. If this update matches nothing, another tick
      // already took it and we must not send a second push.
      const { count } = await this.prisma.plan.updateMany({
        where: { id: plan.id, startReminderSentAt: null },
        data: { startReminderSentAt: now },
      });

      if (!count) {
        continue;
      }

      await this.notificationsService.dispatch([plan.ownerId], {
        type: NotificationType.plan_start_reminder,
        title: 'Start your plan?',
        body: `It is time to leave for "${plan.title}". Tap to start sharing your location.`,
        data: { planId: plan.id },
      });
    }

    if (due.length) {
      this.logger.log(`Sent ${due.length} plan start reminder(s)`);
    }
  }

  /**
   * ETA passed while still active: alert once, but leave the plan running so
   * location keeps flowing and a late arrival can still be marked.
   */
  private async flagMissedPlans(now: Date): Promise<void> {
    const overdue = await this.prisma.plan.findMany({
      where: {
        status: PlanStatus.active,
        expectedArrivalTime: { lte: now },
        missedNotifiedAt: null,
      },
      include: planWatcherInclude,
    });

    for (const plan of overdue) {
      const { count } = await this.prisma.plan.updateMany({
        where: { id: plan.id, missedNotifiedAt: null },
        data: { status: PlanStatus.missed, missedNotifiedAt: now },
      });

      if (!count) {
        continue;
      }

      const recipients = [
        plan.ownerId,
        ...plan.watchers.map((watcher) => watcher.userId),
      ];

      await this.notificationsService.dispatch(recipients, {
        type: NotificationType.plan_missed,
        title: 'Trip is running late',
        body: `${plan.owner.name} has not arrived at ${plan.destinationAddress} yet`,
        data: { planId: plan.id, ownerId: plan.ownerId },
      });
    }

    if (overdue.length) {
      this.logger.log(`Flagged ${overdue.length} plan(s) as missed`);
    }
  }

  /**
   * Never started and the window has closed. Silent by design: nothing was
   * ever shared, so there is nothing to report to anyone.
   */
  private async expireUnstartedPlans(now: Date): Promise<void> {
    const { count } = await this.prisma.plan.updateMany({
      where: {
        status: PlanStatus.pending,
        expectedArrivalTime: { lte: now },
      },
      data: { status: PlanStatus.expired, endedAt: now },
    });

    if (count) {
      this.logger.log(`Expired ${count} plan(s) that were never started`);
    }
  }
}
