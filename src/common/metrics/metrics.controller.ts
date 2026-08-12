import { Controller, Get, Header } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { BookingMetrics } from './booking-metrics';

/** Thin Prometheus scrape endpoint — Design §7.3. */
@ApiExcludeController()
@Controller('metrics')
export class MetricsController {
  constructor(private readonly bookingMetrics: BookingMetrics) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  scrape(): string {
    return this.bookingMetrics.toPrometheus();
  }
}
