import { PaginationDto } from '../dto/pagination.dto';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPage: number;
}

export interface PaginationOptions {
  page: number;
  limit: number;
  skip: number;
  take: number;
  orderBy: Record<string, 'asc' | 'desc'>;
}

/**
 * Turns page/limit/sortBy/sortOrder into Prisma-ready arguments.
 * `allowedSortFields` keeps an arbitrary query string out of `orderBy`.
 */
export const calculatePagination = (
  query: PaginationDto,
  allowedSortFields: readonly string[],
  defaultSortField = 'createdAt',
): PaginationOptions => {
  const page = query.page && query.page > 0 ? query.page : 1;
  const limit =
    query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 10;
  const sortBy =
    query.sortBy && allowedSortFields.includes(query.sortBy)
      ? query.sortBy
      : defaultSortField;
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    take: limit,
    orderBy: { [sortBy]: sortOrder },
  };
};

export const buildMeta = (
  total: number,
  page: number,
  limit: number,
): PaginationMeta => ({
  page,
  limit,
  total,
  totalPage: Math.ceil(total / limit) || 0,
});
