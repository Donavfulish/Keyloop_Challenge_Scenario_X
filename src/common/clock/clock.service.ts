import { Inject, Injectable, Optional } from '@nestjs/common';
import { DateTime } from 'luxon';
import { DomainError } from '../errors/domain-error';
import {
  CLOCK_NOW,
  CLOSE_LOCAL,
  DEALERSHIP_TIMEZONE,
  OPEN_LOCAL,
  OPERATING_WEEKDAYS,
} from './clock.constants';
import type { ClockNow } from './clock.constants';

export type BookableIntervalOk = {
  ok: true;
  start: Date;
  end: Date;
};

export type BookableIntervalFail = {
  ok: false;
  code: 'OUTSIDE_OPERATING_HOURS';
  message: string;
};

export type BookableIntervalResult = BookableIntervalOk | BookableIntervalFail;

export type LocalDayUtcBounds = {
  /** Inclusive local midnight as UTC instant (half-open day start). */
  startUtc: Date;
  /** Exclusive next local midnight as UTC instant. */
  endUtc: Date;
};

/**
 * App-layer dealership clock / operating hours (Design §2).
 *
 * Hours rule (local Asia/Ho_Chi_Minh): Mon–Fri 08:00–17:00.
 * Entire half-open [start, end) must fit: local start ≥ 08:00, local end ≤ 17:00
 * (finish exactly at 17:00 is allowed). Past starts use the same product code.
 */
@Injectable()
export class ClockService {
  private readonly nowFn: ClockNow;

  constructor(@Optional() @Inject(CLOCK_NOW) nowFn?: ClockNow) {
    this.nowFn = nowFn ?? (() => new Date());
  }

  /** Injectable wall clock (overridable in unit tests). */
  now(): Date {
    return this.nowFn();
  }

  /**
   * Parse ISO-8601 start into a UTC instant.
   * Malformed input → DomainError VALIDATION_ERROR (distinct from hours rejection).
   */
  parseStart(iso8601: string): Date {
    const dt = DateTime.fromISO(iso8601, { setZone: true });
    if (!dt.isValid) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `Invalid ISO-8601 startTime: ${dt.invalidReason ?? 'unparsable'}`,
      );
    }
    return dt.toUTC().toJSDate();
  }

  computeEnd(start: Date, durationMinutes: number): Date {
    return DateTime.fromJSDate(start, { zone: 'utc' })
      .plus({ minutes: durationMinutes })
      .toJSDate();
  }

  /**
   * Past check + entire-interval-within-hours.
   * Failures use OUTSIDE_OPERATING_HOURS (past and outside-hours share this code).
   */
  evaluateBookableInterval(
    start: Date,
    durationMinutes: number,
  ): BookableIntervalResult {
    const end = this.computeEnd(start, durationMinutes);

    if (start.getTime() < this.now().getTime()) {
      return {
        ok: false,
        code: 'OUTSIDE_OPERATING_HOURS',
        message: 'Appointment start is in the past',
      };
    }

    if (!this.isEntirelyWithinOperatingHours(start, end)) {
      return {
        ok: false,
        code: 'OUTSIDE_OPERATING_HOURS',
        message:
          'Appointment interval must fit entirely within Mon–Fri 08:00–17:00 Asia/Ho_Chi_Minh',
      };
    }

    return { ok: true, start, end };
  }

  /**
   * Local calendar `date` (YYYY-MM-DD) in Asia/Ho_Chi_Minh → half-open UTC bounds
   * [local midnight, next local midnight) for list-by-day queries (plan 05).
   */
  localDayUtcBounds(date: string): LocalDayUtcBounds {
    const dayStart = DateTime.fromISO(date, {
      zone: DEALERSHIP_TIMEZONE,
    }).startOf('day');

    if (!dayStart.isValid) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `Invalid local calendar date (expected YYYY-MM-DD): ${date}`,
      );
    }

    const dayEnd = dayStart.plus({ days: 1 });
    return {
      startUtc: dayStart.toUTC().toJSDate(),
      endUtc: dayEnd.toUTC().toJSDate(),
    };
  }

  /**
   * Same local weekday Mon–Fri; local start ≥ 08:00; local end ≤ 17:00.
   * Interval must not leave the same local operating window (e.g. Fri→Sat).
   */
  private isEntirelyWithinOperatingHours(start: Date, end: Date): boolean {
    const startLocal = DateTime.fromJSDate(start, {
      zone: DEALERSHIP_TIMEZONE,
    });
    const endLocal = DateTime.fromJSDate(end, { zone: DEALERSHIP_TIMEZONE });

    if (!OPERATING_WEEKDAYS.has(startLocal.weekday)) {
      return false;
    }

    // Must not spill into another local calendar day (weekend / next open window).
    if (!startLocal.hasSame(endLocal, 'day')) {
      return false;
    }

    const open = startLocal.set({
      hour: OPEN_LOCAL.hour,
      minute: OPEN_LOCAL.minute,
      second: 0,
      millisecond: 0,
    });
    const close = startLocal.set({
      hour: CLOSE_LOCAL.hour,
      minute: CLOSE_LOCAL.minute,
      second: 0,
      millisecond: 0,
    });

    // Half-open [start, end): end equal to close (17:00) is allowed.
    return startLocal >= open && endLocal <= close;
  }
}
