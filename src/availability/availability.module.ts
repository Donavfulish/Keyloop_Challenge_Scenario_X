import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';

/** Availability preview reads — GET /availability (plan 05). */
@Module({
  imports: [AppointmentsModule],
  controllers: [AvailabilityController],
  providers: [AvailabilityService],
})
export class AvailabilityModule {}
