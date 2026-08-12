import { Injectable } from '@nestjs/common';

const DURATION_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

/**
 * In-process booking-path metrics (Design §7.3).
 * Exposed as Prometheus text via GET /metrics — no prom-client dependency.
 */
@Injectable()
export class BookingMetrics {
  private createdTotal = 0;
  private readonly rejectedByCode = new Map<string, number>();
  private durationCount = 0;
  private durationSumMs = 0;
  private readonly durationBuckets = new Map<number, number>();

  constructor() {
    for (const le of DURATION_BUCKETS_MS) {
      this.durationBuckets.set(le, 0);
    }
  }

  recordCreated(): void {
    this.createdTotal += 1;
  }

  recordRejected(code: string): void {
    this.rejectedByCode.set(code, (this.rejectedByCode.get(code) ?? 0) + 1);
  }

  recordDuration(durationMs: number): void {
    const ms = Math.max(0, durationMs);
    this.durationCount += 1;
    this.durationSumMs += ms;
    for (const le of DURATION_BUCKETS_MS) {
      if (ms <= le) {
        this.durationBuckets.set(le, (this.durationBuckets.get(le) ?? 0) + 1);
      }
    }
  }

  /** Test helper — reset counters between cases. */
  reset(): void {
    this.createdTotal = 0;
    this.rejectedByCode.clear();
    this.durationCount = 0;
    this.durationSumMs = 0;
    for (const le of DURATION_BUCKETS_MS) {
      this.durationBuckets.set(le, 0);
    }
  }

  getCreatedTotal(): number {
    return this.createdTotal;
  }

  getRejectedTotal(code: string): number {
    return this.rejectedByCode.get(code) ?? 0;
  }

  toPrometheus(): string {
    const lines: string[] = [];

    lines.push('# HELP appointments_created_total Confirmed appointments created');
    lines.push('# TYPE appointments_created_total counter');
    lines.push(`appointments_created_total ${this.createdTotal}`);

    lines.push(
      '# HELP appointments_rejected_total Booking create rejections by error code',
    );
    lines.push('# TYPE appointments_rejected_total counter');
    const codes = [...this.rejectedByCode.keys()].sort();
    for (const code of codes) {
      const n = this.rejectedByCode.get(code) ?? 0;
      lines.push(
        `appointments_rejected_total{code="${escapeLabel(code)}"} ${n}`,
      );
    }

    lines.push(
      '# HELP booking_transaction_duration_ms Booking create wall time (includes txn)',
    );
    lines.push('# TYPE booking_transaction_duration_ms histogram');
    for (const le of DURATION_BUCKETS_MS) {
      lines.push(
        `booking_transaction_duration_ms_bucket{le="${le}"} ${this.durationBuckets.get(le) ?? 0}`,
      );
    }
    lines.push(
      `booking_transaction_duration_ms_bucket{le="+Inf"} ${this.durationCount}`,
    );
    lines.push(`booking_transaction_duration_ms_sum ${this.durationSumMs}`);
    lines.push(`booking_transaction_duration_ms_count ${this.durationCount}`);

    return `${lines.join('\n')}\n`;
  }
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}
