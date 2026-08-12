import { Global, Module } from '@nestjs/common';
import { BookingMetrics } from './booking-metrics';
import { MetricsController } from './metrics.controller';

@Global()
@Module({
  controllers: [MetricsController],
  providers: [BookingMetrics],
  exports: [BookingMetrics],
})
export class MetricsModule {}
