import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { BookingService } from './booking.service';
import { AppointmentCreatedDto } from './dto/appointment-created.dto';
import { CreateAppointmentDto } from './dto/create-appointment.dto';

@ApiTags('appointments')
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a confirmed appointment (atomic booking transaction)',
    description:
      'Validates refs + operating hours, then in one PostgreSQL transaction ' +
      'locks vehicle → candidate bays → candidate techs (FOR UPDATE), applies ' +
      'half-open overlap + first-fit allocation, inserts CONFIRMED.',
  })
  @ApiCreatedResponse({ type: AppointmentCreatedDto })
  @ApiBadRequestResponse({
    description: 'VALIDATION_ERROR | OUTSIDE_OPERATING_HOURS',
  })
  @ApiNotFoundResponse({
    description:
      'DEALERSHIP_NOT_FOUND | CUSTOMER_NOT_FOUND | VEHICLE_NOT_FOUND | SERVICE_TYPE_NOT_FOUND',
  })
  @ApiConflictResponse({
    description:
      'VEHICLE_ALREADY_BOOKED | NO_QUALIFIED_TECH | NO_BAY_AVAILABLE | NO_BAY_TECH_COMBINATION | DUPLICATE_APPOINTMENT | CONFLICT',
  })
  create(@Body() dto: CreateAppointmentDto): Promise<AppointmentCreatedDto> {
    return this.bookingService.create(dto);
  }
}
