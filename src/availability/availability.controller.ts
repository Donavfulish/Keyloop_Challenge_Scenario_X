import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AvailabilityService } from './availability.service';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { AvailabilityResponseDto } from './dto/availability-response.dto';

@ApiTags('availability')
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Get()
  @ApiOperation({
    summary: 'Preview capacity for a slot (read-only)',
    description:
      'Uses the same hours, eligibility, half-open overlap, and first-fit rules as ' +
      'POST /appointments, but takes no FOR UPDATE locks and writes nothing. ' +
      'Capacity / vehicle infeasibility returns 200 with available=false + reason. ' +
      'Create must still re-check under locks — preview is not a reservation.',
  })
  @ApiOkResponse({ type: AvailabilityResponseDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_ERROR | OUTSIDE_OPERATING_HOURS',
  })
  @ApiNotFoundResponse({
    description:
      'DEALERSHIP_NOT_FOUND | VEHICLE_NOT_FOUND | SERVICE_TYPE_NOT_FOUND',
  })
  preview(
    @Query() query: AvailabilityQueryDto,
  ): Promise<AvailabilityResponseDto> {
    return this.availabilityService.preview(query);
  }
}
