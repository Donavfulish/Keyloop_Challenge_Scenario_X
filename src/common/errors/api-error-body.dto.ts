import { ApiProperty } from '@nestjs/swagger';

/** Public error body — Design §3.4 / api-errors.mdc. */
export class ApiErrorBodyDto {
  @ApiProperty({
    example: 'DUPLICATE_APPOINTMENT',
    description: 'Stable product error code',
  })
  code!: string;

  @ApiProperty({
    example:
      'An appointment already exists for this customer, vehicle, and start time',
  })
  message!: string;
}
