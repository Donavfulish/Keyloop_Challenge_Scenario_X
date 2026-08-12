import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { CLOCK_NOW } from '../clock/clock.constants';
import { ClockService } from '../clock/clock.service';
import { DomainError } from '../errors/domain-error';
import { BookingMetrics } from '../metrics/booking-metrics';
import { BookingRepository } from '../../appointments/booking.repository';
import { BookingService } from '../../appointments/booking.service';
import { CreateAppointmentDto } from '../../appointments/dto/create-appointment.dto';

/**
 * Unit tests for booking create metrics/logs — no Postgres.
 * Complements integration metrics assertions when DB is available.
 */
describe('BookingService create observability (unit)', () => {
  const fixedNow = new Date('2026-09-07T00:00:00.000Z');
  const dto: CreateAppointmentDto = {
    dealershipId: 'd0000000-0000-4000-8000-000000000001',
    customerId: 'c0000000-0000-4000-8000-000000000001',
    vehicleId: 'c1000000-0000-4000-8000-000000000001',
    serviceTypeId: 'b0000000-0000-4000-8000-000000000001',
    startTime: '2026-09-07T09:00:00+07:00',
  };

  let booking: BookingService;
  let metrics: BookingMetrics;
  let repo: {
    findDealership: jest.Mock;
    findCustomer: jest.Mock;
    findVehicle: jest.Mock;
    findServiceType: jest.Mock;
    runInTransaction: jest.Mock;
    findAggregateById: jest.Mock;
  };
  let logSpy: jest.SpyInstance;

  beforeEach(async () => {
    metrics = new BookingMetrics();
    repo = {
      findDealership: jest.fn().mockResolvedValue({ id: dto.dealershipId }),
      findCustomer: jest.fn().mockResolvedValue({ id: dto.customerId }),
      findVehicle: jest.fn().mockResolvedValue({ id: dto.vehicleId }),
      findServiceType: jest.fn().mockResolvedValue({
        id: dto.serviceTypeId,
        durationMinutes: 60,
        requiredBayType: 'GENERAL',
        requiredSkillId: 'a0000000-0000-4000-8000-000000000001',
      }),
      runInTransaction: jest.fn(),
      findAggregateById: jest.fn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        BookingService,
        ClockService,
        { provide: CLOCK_NOW, useValue: () => fixedNow },
        { provide: BookingRepository, useValue: repo },
        { provide: BookingMetrics, useValue: metrics },
      ],
    }).compile();

    booking = moduleRef.get(BookingService);
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  it('bumps created counter and logs outcome=created on success', async () => {
    const appointmentId = 'aaaaaaaa-0000-4000-8000-000000000001';
    repo.runInTransaction.mockResolvedValue(appointmentId);
    repo.findAggregateById.mockResolvedValue({
      id: appointmentId,
      startAt: new Date('2026-09-07T02:00:00.000Z'),
      endAt: new Date('2026-09-07T03:00:00.000Z'),
      dealership: { id: dto.dealershipId, name: 'Demo', timezone: 'Asia/Ho_Chi_Minh' },
      customer: { id: dto.customerId, name: 'Pat', email: 'pat@example.com' },
      vehicle: {
        id: dto.vehicleId,
        vin: 'DEMOVIN0000000001',
        make: 'Toyota',
        model: 'Corolla',
        year: 2022,
      },
      serviceType: {
        id: dto.serviceTypeId,
        code: 'OIL_CHANGE',
        name: 'Oil Change',
        durationMinutes: 60,
      },
      technician: { id: 'f0000000-0000-4000-8000-000000000001', name: 'Alex' },
      serviceBay: {
        id: 'e0000000-0000-4000-8000-000000000001',
        code: 'GEN-01',
        bayType: 'GENERAL',
      },
    });

    await booking.create(dto);

    expect(metrics.getCreatedTotal()).toBe(1);
    expect(metrics.toPrometheus()).toMatch(/booking_transaction_duration_ms_count 1/);
    expect(logSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'created',
        appointmentId,
        bayId: 'e0000000-0000-4000-8000-000000000001',
        technicianId: 'f0000000-0000-4000-8000-000000000001',
        route: 'POST /appointments',
      }),
    );
  });

  it('bumps rejected counter for DUPLICATE_APPOINTMENT', async () => {
    repo.runInTransaction.mockRejectedValue(
      new DomainError(
        'DUPLICATE_APPOINTMENT',
        'An appointment already exists for this customer, vehicle, and start time',
      ),
    );

    await expect(booking.create(dto)).rejects.toMatchObject({
      code: 'DUPLICATE_APPOINTMENT',
    });

    expect(metrics.getRejectedTotal('DUPLICATE_APPOINTMENT')).toBe(1);
    expect(metrics.getCreatedTotal()).toBe(0);
    expect(logSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'conflict',
        errorCode: 'DUPLICATE_APPOINTMENT',
      }),
    );
  });
});
