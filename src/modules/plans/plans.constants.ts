import { PlanStatus, Prisma } from '@prisma/client';

/**
 * A plan is "live" while location should still flow to its watchers.
 *
 * `missed` is in here on purpose: passing the ETA raises one alert but does
 * not end the trip, so the owner can still be tracked and can still mark
 * themselves arrived late.
 */
export const PLAN_LIVE_STATUSES: PlanStatus[] = [
  PlanStatus.active,
  PlanStatus.missed,
];

export const isPlanLive = (status: PlanStatus): boolean =>
  PLAN_LIVE_STATUSES.includes(status);

export const planWatcherInclude = {
  watchers: {
    include: {
      user: {
        select: { id: true, name: true, email: true, profileImgUrl: true },
      },
    },
  },
  owner: {
    select: { id: true, name: true, email: true, profileImgUrl: true },
  },
} satisfies Prisma.PlanInclude;

export type PlanWithWatchers = Prisma.PlanGetPayload<{
  include: typeof planWatcherInclude;
}>;
