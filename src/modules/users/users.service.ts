import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  buildMeta,
  calculatePagination,
  PaginationMeta,
} from '../../common/utils/pagination';
import { BlockUserDto } from './dto/block-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { SafeUser, userSelect } from './users.select';

const SORTABLE_FIELDS = ['createdAt', 'updatedAt', 'name', 'email'] as const;

/** Suffix appended to a soft-deleted user's email so the address is freed. */
const DELETED_SUFFIX = '(deleted';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getAllUsers(
    query: QueryUsersDto,
  ): Promise<{ meta: PaginationMeta; data: SafeUser[] }> {
    const { skip, take, page, limit, orderBy } = calculatePagination(
      query,
      SORTABLE_FIELDS,
    );

    const conditions: Prisma.UserWhereInput[] = [];

    if (query.searchTerm) {
      conditions.push({
        OR: [
          { name: { contains: query.searchTerm, mode: 'insensitive' } },
          { email: { contains: query.searchTerm, mode: 'insensitive' } },
        ],
      });
    }

    if (query.role !== undefined) {
      conditions.push({ role: query.role });
    }
    if (query.isBlocked !== undefined) {
      conditions.push({ isBlocked: query.isBlocked });
    }
    if (query.isEmailVerified !== undefined) {
      conditions.push({ isEmailVerified: query.isEmailVerified });
    }
    // Deleted accounts are hidden unless the admin explicitly asks for them.
    conditions.push({ isDeleted: query.isDeleted ?? false });

    const where: Prisma.UserWhereInput = { AND: conditions };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userSelect,
        orderBy,
        skip,
        take,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { meta: buildMeta(total, page, limit), data };
  }

  async findById(id: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: userSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  /** `GET /users/:id` — admins see anyone, everyone else only themselves. */
  async findByIdForRequester(
    id: string,
    requesterId: string,
    requesterRole: UserRole,
  ): Promise<SafeUser> {
    if (requesterRole !== UserRole.admin && requesterId !== id) {
      throw new ForbiddenException('You can only view your own account');
    }

    return this.findById(id);
  }

  async updateMyProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<SafeUser> {
    await this.findById(userId);

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.profileImgUrl !== undefined && {
          profileImgUrl: dto.profileImgUrl,
        }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.dob !== undefined && { dob: new Date(dto.dob) }),
      },
      select: userSelect,
    });
  }

  async setBlockedStatus(
    adminId: string,
    targetId: string,
    dto: BlockUserDto,
  ): Promise<SafeUser> {
    if (adminId === targetId) {
      throw new BadRequestException('You cannot block your own account');
    }

    const target = await this.findById(targetId);

    if (target.isDeleted) {
      throw new BadRequestException('This account has been deleted');
    }

    return this.prisma.user.update({
      where: { id: targetId },
      data: { isBlocked: dto.isBlocked },
      select: userSelect,
    });
  }

  async updateRole(
    adminId: string,
    targetId: string,
    dto: UpdateRoleDto,
  ): Promise<SafeUser> {
    if (adminId === targetId) {
      throw new BadRequestException('You cannot change your own role');
    }

    const target = await this.findById(targetId);

    if (target.isDeleted) {
      throw new BadRequestException('This account has been deleted');
    }

    return this.prisma.user.update({
      where: { id: targetId },
      data: { role: dto.role },
      select: userSelect,
    });
  }

  /**
   * Soft delete. The email is renamed so the original address is freed for a
   * fresh signup while the row (and its history) is kept:
   *   naim@x.com -> naim@x.com(deleted) -> naim@x.com(deleted2) -> ...
   * There is deliberately no "(deleted1)".
   */
  async softDeleteMyAccount(userId: string): Promise<SafeUser> {
    // Retry covers the race where two accounts sharing a base email are
    // deleted at the same moment and pick the same suffix.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.performSoftDelete(userId);
      } catch (error) {
        const isUniqueClash =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';

        if (!isUniqueClash || attempt === 2) {
          throw error;
        }
      }
    }

    throw new BadRequestException('Could not delete the account, try again');
  }

  private performSoftDelete(userId: string): Promise<SafeUser> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });

      if (!user) {
        throw new NotFoundException('User not found');
      }
      if (user.isDeleted) {
        throw new BadRequestException('This account is already deleted');
      }

      const email = await this.nextDeletedEmail(tx, user.email);

      await tx.otp.deleteMany({ where: { userId } });

      return tx.user.update({
        where: { id: userId },
        data: {
          email,
          originalEmail: user.email,
          isDeleted: true,
          deletedAt: new Date(),
        },
        select: userSelect,
      });
    });
  }

  private async nextDeletedEmail(
    tx: Prisma.TransactionClient,
    baseEmail: string,
  ): Promise<string> {
    // The "(" right after the base makes this prefix exact: a search for
    // "naim@x.com(deleted" cannot match "naim@x.com.bd(deleted)".
    const rows = await tx.user.findMany({
      where: { email: { startsWith: `${baseEmail}${DELETED_SUFFIX}` } },
      select: { email: true },
    });

    const taken = new Set(rows.map((row) => row.email));

    let candidate = `${baseEmail}${DELETED_SUFFIX})`;
    let counter = 2;

    while (taken.has(candidate)) {
      candidate = `${baseEmail}${DELETED_SUFFIX}${counter})`;
      counter += 1;
    }

    return candidate;
  }
}
