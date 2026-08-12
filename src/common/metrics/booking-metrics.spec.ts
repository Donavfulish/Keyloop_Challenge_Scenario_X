import { BookingMetrics } from './booking-metrics';

describe('BookingMetrics', () => {
  let metrics: BookingMetrics;

  beforeEach(() => {
    metrics = new BookingMetrics();
  });

  it('exposes Prometheus counters and histogram after create + reject', () => {
    metrics.recordCreated();
    metrics.recordDuration(12);
    metrics.recordRejected('DUPLICATE_APPOINTMENT');
    metrics.recordDuration(8);

    const text = metrics.toPrometheus();
    expect(text).toContain('# TYPE appointments_created_total counter');
    expect(text).toContain('appointments_created_total 1');
    expect(text).toContain(
      'appointments_rejected_total{code="DUPLICATE_APPOINTMENT"} 1',
    );
    expect(text).toContain('# TYPE booking_transaction_duration_ms histogram');
    expect(text).toContain('booking_transaction_duration_ms_count 2');
    expect(text).toContain('booking_transaction_duration_ms_sum 20');
  });
});
