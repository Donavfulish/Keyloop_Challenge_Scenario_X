import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller';
import { BookingRepository } from './booking.repository';
import { BookingService } from './booking.service';

/** Booking create + appointment get/list — plans 04–05. */
@Module({
  controllers: [AppointmentsController],
  providers: [BookingService, BookingRepository],
  exports: [BookingService, BookingRepository],
})
export class AppointmentsModule {}
