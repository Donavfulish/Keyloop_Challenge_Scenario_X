import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorBodyDto } from '../common/errors/api-error-body.dto';
import { BookingService } from './booking.service';
import { AppointmentCreatedDto } from './dto/appointment-created.dto';
import { AppointmentListResponseDto } from './dto/appointment-list-response.dto';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';

@ApiTags('appointments')
@ApiHeader({
  name: 'X-Request-Id',
  required: false,
  description:
    'Optional correlation id. Honored when non-empty; otherwise a UUID is generated. Echoed on every response.',
})
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly bookingService: BookingService) {}

  @Get()
  @ApiOperation({
    summary: 'List appointments by dealership + local calendar day',
    description:
      'Interprets date as YYYY-MM-DD in Asia/Ho_Chi_Minh; returns appointments ' +
      'whose [start, end) intersects the half-open local-day UTC window. ' +
      'Paginated (page default 1, limit default 20, max 100). Empty day → total 0.',
  })
  @ApiOkResponse({ type: AppointmentListResponseDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_ERROR',
    type: ApiErrorBodyDto,
  })
  @ApiNotFoundResponse({
    description: 'DEALERSHIP_NOT_FOUND',
    type: ApiErrorBodyDto,
  })
  listByDay(
    @Query() query: ListAppointmentsQueryDto,
  ): Promise<AppointmentListResponseDto> {
    return this.bookingService.listByDay(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a confirmed appointment by id',
  })
  @ApiOkResponse({ type: AppointmentCreatedDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_ERROR (malformed UUID)',
    type: ApiErrorBodyDto,
  })
  @ApiNotFoundResponse({
    description: 'APPOINTMENT_NOT_FOUND',
    type: ApiErrorBodyDto,
  })
  findById(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AppointmentCreatedDto> {
    return this.bookingService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a confirmed appointment (atomic booking transaction)',
    description:
      'Validates refs + operating hours, then in one PostgreSQL transaction ' +
      'locks vehicle → candidate bays → candidate techs (FOR UPDATE), applies ' +
      'half-open overlap + first-fit allocation, inserts CONFIRMED. ' +
      'Create always re-checks under locks — availability preview is not a hold.',
  })
  @ApiCreatedResponse({ type: AppointmentCreatedDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_ERROR | OUTSIDE_OPERATING_HOURS',
    type: ApiErrorBodyDto,
  })
  @ApiNotFoundResponse({
    description:
      'DEALERSHIP_NOT_FOUND | CUSTOMER_NOT_FOUND | VEHICLE_NOT_FOUND | SERVICE_TYPE_NOT_FOUND',
    type: ApiErrorBodyDto,
  })
  @ApiConflictResponse({
    description:
      'VEHICLE_ALREADY_BOOKED | NO_QUALIFIED_TECH | NO_BAY_AVAILABLE | NO_BAY_TECH_COMBINATION | DUPLICATE_APPOINTMENT | CONFLICT',
    type: ApiErrorBodyDto,
  })
  create(@Body() dto: CreateAppointmentDto): Promise<AppointmentCreatedDto> {
    return this.bookingService.create(dto);
  }
}
