import { Prisma } from '@prisma/client';

/**
 * The single definition of what a User looks like on the wire.
 * `password` is deliberately absent — every read in the app goes through this,
 * so the hash can never leak into a response.
 */
export const userSelect = {
  id: true,
  name: true,
  email: true,
  profileImgUrl: true,
  role: true,
  dob: true,
  address: true,
  isEmailVerified: true,
  isBlocked: true,
  isDeleted: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{ select: typeof userSelect }>;
