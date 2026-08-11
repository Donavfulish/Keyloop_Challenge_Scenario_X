import { Test, TestingModule } from '@nestjs/testing';
import { DomainError } from '../errors/domain-error';
import { CLOCK_NOW } from './clock.constants';
import { ClockService } from './clock.service';

describe('ClockService', () => {
  const fixedNow = new Date('2026-08-11T02:00:00.000Z'); // Tue 09:00 ICT

  let clock: ClockService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClockService,
        { provide: CLOCK_NOW, useValue: () => fixedNow },
      ],
    }).compile();

    clock = module.get(ClockService);
  });

  describe('parseStart', () => {
    it('parses valid ISO-8601 to a Date instant', () => {
      const start = clock.parseStart('2026-08-11T09:00:00+07:00');
      expect(start.toISOString()).toBe('2026-08-11T02:00:00.000Z');
    });

    it('rejects malformed ISO with VALIDATION_ERROR', () => {
      expect(() => clock.parseStart('not-a-timestamp')).toThrow(DomainError);
      try {
        clock.parseStart('not-a-timestamp');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe('VALIDATION_ERROR');
      }
    });
  });

  describe('computeEnd', () => {
    it('adds durationMinutes to start', () => {
      const start = new Date('2026-08-11T02:00:00.000Z');
      const end = clock.computeEnd(start, 60);
      expect(end.toISOString()).toBe('2026-08-11T03:00:00.000Z');
    });
  });

  describe('evaluateBookableInterval', () => {
    it('accepts weekday 09:00 + 60 min with end = start + 60', () => {
      const start = new Date('2026-08-11T02:00:00.000Z'); // Tue 09:00 ICT
      const result = clock.evaluateBookableInterval(start, 60);

      expect(result).toEqual({
        ok: true,
        start,
        end: new Date('2026-08-11T03:00:00.000Z'),
      });
    });

    it('allows finish exactly at 17:00 local (16:00 + 60)', () => {
      const start = new Date('2026-08-11T09:00:00.000Z'); // Tue 16:00 ICT
      const result = clock.evaluateBookableInterval(start, 60);

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.end.toISOString()).toBe('2026-08-11T10:00:00.000Z'); // 17:00 ICT
      }
    });

    it('rejects overrun past 17:00 (16:00 + 90 ALIGNMENT)', () => {
      const start = new Date('2026-08-11T09:00:00.000Z'); // Tue 16:00 ICT
      const result = clock.evaluateBookableInterval(start, 90);

      expect(result).toEqual({
        ok: false,
        code: 'OUTSIDE_OPERATING_HOURS',
        message: expect.stringContaining('Mon–Fri 08:00–17:00'),
      });
    });

    it('rejects start before 08:00 local', () => {
      // Wed after fixedNow so past-check does not short-circuit hours validation
      const start = new Date('2026-08-12T00:59:00.000Z'); // Wed 07:59 ICT
      const result = clock.evaluateBookableInterval(start, 60);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('OUTSIDE_OPERATING_HOURS');
        expect(result.message).toContain('Mon–Fri 08:00–17:00');
      }
    });

    it('rejects Saturday start', () => {
      const start = new Date('2026-08-15T02:00:00.000Z'); // Sat 09:00 ICT
      const result = clock.evaluateBookableInterval(start, 60);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('OUTSIDE_OPERATING_HOURS');
      }
    });

    it('rejects Sunday start', () => {
      const start = new Date('2026-08-16T02:00:00.000Z'); // Sun 09:00 ICT
      const result = clock.evaluateBookableInterval(start, 60);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('OUTSIDE_OPERATING_HOURS');
      }
    });

    it('rejects past starts with OUTSIDE_OPERATING_HOURS', () => {
      const start = new Date('2026-08-11T01:59:00.000Z'); // before fixedNow
      const result = clock.evaluateBookableInterval(start, 60);

      expect(result).toEqual({
        ok: false,
        code: 'OUTSIDE_OPERATING_HOURS',
        message: 'Appointment start is in the past',
      });
    });
  });

  describe('localDayUtcBounds', () => {
    it('maps 2026-08-11 local day to UTC+7 half-open midnight bounds', () => {
      const bounds = clock.localDayUtcBounds('2026-08-11');

      expect(bounds.startUtc.toISOString()).toBe('2026-08-10T17:00:00.000Z');
      expect(bounds.endUtc.toISOString()).toBe('2026-08-11T17:00:00.000Z');
    });

    it('rejects invalid date strings with VALIDATION_ERROR', () => {
      expect(() => clock.localDayUtcBounds('11-08-2026')).toThrow(DomainError);
      try {
        clock.localDayUtcBounds('not-a-date');
      } catch (err) {
        expect((err as DomainError).code).toBe('VALIDATION_ERROR');
      }
    });
  });
});
