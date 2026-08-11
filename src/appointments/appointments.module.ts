import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller';
import { BookingRepository } from './booking.repository';
import { BookingService } from './booking.service';

/** Booking / appointment write path — POST /appointments (plan 04). */
@Module({
  controllers: [AppointmentsController],
  providers: [BookingService, BookingRepository],
  exports: [BookingService],
})
export class AppointmentsModule {}
