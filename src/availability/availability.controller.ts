import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorBodyDto } from '../common/errors/api-error-body.dto';
import { AvailabilityService } from './availability.service';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { AvailabilityResponseDto } from './dto/availability-response.dto';

@ApiTags('availability')
@ApiHeader({
  name: 'X-Request-Id',
  required: false,
  description:
    'Optional correlation id. Honored when non-empty; otherwise a UUID is generated. Echoed on every response.',
})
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
    type: ApiErrorBodyDto,
  })
  @ApiNotFoundResponse({
    description:
      'DEALERSHIP_NOT_FOUND | VEHICLE_NOT_FOUND | SERVICE_TYPE_NOT_FOUND',
    type: ApiErrorBodyDto,
  })
  preview(
    @Query() query: AvailabilityQueryDto,
  ): Promise<AvailabilityResponseDto> {
    return this.availabilityService.preview(query);
  }
}
