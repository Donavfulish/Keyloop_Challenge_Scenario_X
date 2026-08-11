import { ApiProperty } from '@nestjs/swagger';
import { AppointmentCreatedDto } from './appointment-created.dto';

/** GET /appointments list success — Design §10. */
export class AppointmentListResponseDto {
  @ApiProperty({ type: [AppointmentCreatedDto] })
  items!: AppointmentCreatedDto[];

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 0, description: 'Total matching rows (all pages)' })
  total!: number;
}
