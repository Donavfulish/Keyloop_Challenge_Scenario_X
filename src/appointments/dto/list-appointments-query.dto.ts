import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  LIST_DEFAULT_LIMIT,
  LIST_DEFAULT_PAGE,
  LIST_MAX_LIMIT,
} from '../list-pagination.constants';

/** GET /appointments list-by-day query — Design §10. */
export class ListAppointmentsQueryDto {
  @ApiProperty({
    format: 'uuid',
    example: 'd0000000-0000-4000-8000-000000000001',
  })
  @IsUUID()
  dealershipId!: string;

  @ApiProperty({
    example: '2026-09-07',
    description: 'Local calendar day YYYY-MM-DD in Asia/Ho_Chi_Minh',
  })
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be YYYY-MM-DD',
  })
  date!: string;

  @ApiPropertyOptional({
    default: LIST_DEFAULT_PAGE,
    minimum: 1,
    description: '1-based page index',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = LIST_DEFAULT_PAGE;

  @ApiPropertyOptional({
    default: LIST_DEFAULT_LIMIT,
    minimum: 1,
    maximum: LIST_MAX_LIMIT,
    description: `Page size (max ${LIST_MAX_LIMIT})`,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIST_MAX_LIMIT)
  limit?: number = LIST_DEFAULT_LIMIT;
}
