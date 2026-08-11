import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601, IsNotEmpty, IsUUID } from 'class-validator';

/** POST /appointments body — Design §10 (no VIN). */
export class CreateAppointmentDto {
  @ApiProperty({
    format: 'uuid',
    example: 'd0000000-0000-4000-8000-000000000001',
  })
  @IsUUID()
  dealershipId!: string;

  @ApiProperty({
    format: 'uuid',
    example: 'c0000000-0000-4000-8000-000000000001',
  })
  @IsUUID()
  customerId!: string;

  @ApiProperty({
    format: 'uuid',
    example: 'c1000000-0000-4000-8000-000000000001',
  })
  @IsUUID()
  vehicleId!: string;

  @ApiProperty({
    format: 'uuid',
    example: 'b0000000-0000-4000-8000-000000000001',
    description: 'Service type id (e.g. OIL_CHANGE seed)',
  })
  @IsUUID()
  serviceTypeId!: string;

  @ApiProperty({
    example: '2026-09-07T09:00:00+07:00',
    description: 'ISO-8601 instant; evaluated in Asia/Ho_Chi_Minh hours',
  })
  @IsNotEmpty()
  @IsISO8601({ strict: true })
  startTime!: string;
}
