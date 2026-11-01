import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min, Max, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { BizException } from './errors/biz.exception';
export class PaginationDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
  @ApiPropertyOptional({ type: 'integer', default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) sort?: string;
}
export function parseSort(
  sort: string | undefined,
  allowed: string[],
  fallback = 'createdAt',
): Record<string, 'asc' | 'desc'>[] {
  return (sort ?? fallback).split(',').map((item) => {
    const field = item.replace(/^-/, '');
    if (!allowed.includes(field))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'sort', message: 'Unsupported sort field' },
      ]);
    return { [field]: item.startsWith('-') ? 'desc' : 'asc' };
  });
}
export const softDeleteWhere = (deleted = false) => ({ deletedAt: deleted ? { not: null } : null });
export function pageResult<T>(items: T[], total: number, p: PaginationDto) {
  return { items, total, page: p.page, pageSize: p.pageSize };
}
