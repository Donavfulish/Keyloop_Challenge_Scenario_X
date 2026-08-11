import { ApiProperty } from '@nestjs/swagger';

/** Create success aggregate — Design §10 (nested summaries for Swagger demo). */
export class AppointmentCreatedDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['CONFIRMED'], example: 'CONFIRMED' })
  status!: 'CONFIRMED';

  @ApiProperty({ description: 'ISO-8601 UTC start' })
  startTime!: string;

  @ApiProperty({ description: 'ISO-8601 UTC end (= start + duration)' })
  endTime!: string;

  @ApiProperty({ example: 'Asia/Ho_Chi_Minh' })
  timezone!: string;

  @ApiProperty()
  dealership!: { id: string; name: string; timezone: string };

  @ApiProperty()
  customer!: { id: string; name: string; email: string };

  @ApiProperty()
  vehicle!: {
    id: string;
    vin: string;
    make: string;
    model: string;
    year: number;
  };

  @ApiProperty()
  serviceType!: {
    id: string;
    code: string;
    name: string;
    durationMinutes: number;
  };

  @ApiProperty()
  technician!: { id: string; name: string };

  @ApiProperty()
  serviceBay!: { id: string; code: string; bayType: string };
}
