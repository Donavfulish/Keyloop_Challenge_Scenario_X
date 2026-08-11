import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Capacity reason strings on preview success (not HTTP 409). */
export type AvailabilityReason =
  | 'NO_QUALIFIED_TECH'
  | 'NO_BAY_AVAILABLE'
  | 'NO_BAY_TECH_COMBINATION'
  | 'VEHICLE_ALREADY_BOOKED';

/** GET /availability 200 body — Design §3.3. */
export class AvailabilityResponseDto {
  @ApiProperty()
  available!: boolean;

  @ApiPropertyOptional({
    enum: [
      'NO_QUALIFIED_TECH',
      'NO_BAY_AVAILABLE',
      'NO_BAY_TECH_COMBINATION',
      'VEHICLE_ALREADY_BOOKED',
    ],
  })
  reason?: AvailabilityReason;

  @ApiPropertyOptional({ format: 'uuid' })
  suggestedBayId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  suggestedTechnicianId?: string;
}
