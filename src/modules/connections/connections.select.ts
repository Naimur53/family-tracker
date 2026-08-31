import { Prisma } from '@prisma/client';

/** What another person is allowed to see about a user they can connect to. */
export const connectionUserSelect = {
  id: true,
  name: true,
  email: true,
  profileImgUrl: true,
} satisfies Prisma.UserSelect;

export const connectionInclude = {
  requester: { select: connectionUserSelect },
  addressee: { select: connectionUserSelect },
} satisfies Prisma.ConnectionInclude;

export type ConnectionWithUsers = Prisma.ConnectionGetPayload<{
  include: typeof connectionInclude;
}>;

export type ConnectionUser = Prisma.UserGetPayload<{
  select: typeof connectionUserSelect;
}>;
