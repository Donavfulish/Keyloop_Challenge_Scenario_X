import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { SEED_IDS } from '../../prisma/seed-ids';
import { CLOCK_NOW } from '../common/clock/clock.constants';
import { ClockService } from '../common/clock/clock.service';
import { DomainError } from '../common/errors/domain-error';
import { BookingMetrics } from '../common/metrics/booking-metrics';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { BookingRepository } from './booking.repository';
import { BookingService } from './booking.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';

loadEnv({ path: resolve(__dirname, '../../.env') });
/**
 * Integration tests against Compose Postgres (DATABASE_URL).
 * Requires migrate + seed. Cleans appointments between cases.
 */
describe('BookingService (integration)', () => {
  /** Monday 07:00 ICT — before operating open; bookings use later weekday slots. */
  const fixedNow = new Date('2026-09-07T00:00:00.000Z');

  let moduleRef: TestingModule;
  let booking: BookingService;
  let prisma: PrismaService;
  let metrics: BookingMetrics;

  const oilChangeBody = (
    overrides: Partial<CreateAppointmentDto> = {},
  ): CreateAppointmentDto => ({
    dealershipId: SEED_IDS.dealership,
    customerId: SEED_IDS.customer,
    vehicleId: SEED_IDS.vehicle,
    serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
    startTime: '2026-09-07T09:00:00+07:00',
    ...overrides,
  });

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        BookingService,
        BookingRepository,
        BookingMetrics,
        ClockService,
        { provide: CLOCK_NOW, useValue: () => fixedNow },
      ],
    }).compile();

    booking = moduleRef.get(BookingService);
    prisma = moduleRef.get(PrismaService);
    metrics = moduleRef.get(BookingMetrics);
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await moduleRef.close();
  });

  beforeEach(async () => {
    metrics.reset();
    await prisma.appointment.deleteMany();
    await prisma.serviceBay.updateMany({
      where: { dealershipId: SEED_IDS.dealership },
      data: { isActive: true },
    });
    await prisma.technician.updateMany({
      where: { dealershipId: SEED_IDS.dealership },
      data: { isActive: true },
    });
  });

  it('creates OIL_CHANGE inside hours with first-fit lowest bay+tech', async () => {
    const created = await booking.create(oilChangeBody());

    expect(created.status).toBe('CONFIRMED');
    expect(created.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(created.serviceBay.id).toBe(SEED_IDS.bays.GEN_01);
    expect(created.technician.id).toBe(SEED_IDS.technicians.alexLube);
    expect(created.serviceType.durationMinutes).toBe(60);
    expect(created.startTime).toBe('2026-09-07T02:00:00.000Z');
    expect(created.endTime).toBe('2026-09-07T03:00:00.000Z');
  });

  it('rejects past / outside hours with OUTSIDE_OPERATING_HOURS', async () => {
    await expect(
      booking.create(oilChangeBody({ startTime: '2026-09-05T09:00:00+07:00' })),
    ).rejects.toMatchObject({ code: 'OUTSIDE_OPERATING_HOURS' });

    await expect(
      booking.create(
        oilChangeBody({
          serviceTypeId: SEED_IDS.serviceTypes.ALIGNMENT,
          startTime: '2026-09-07T16:30:00+07:00',
        }),
      ),
    ).rejects.toMatchObject({ code: 'OUTSIDE_OPERATING_HOURS' });
  });

  it('rejects unknown refs with correct *_NOT_FOUND codes', async () => {
    const missing = '00000000-0000-4000-8000-000000000099';

    await expect(
      booking.create(oilChangeBody({ dealershipId: missing })),
    ).rejects.toMatchObject({ code: 'DEALERSHIP_NOT_FOUND' });

    await expect(
      booking.create(oilChangeBody({ customerId: missing })),
    ).rejects.toMatchObject({ code: 'CUSTOMER_NOT_FOUND' });

    await expect(
      booking.create(oilChangeBody({ vehicleId: missing })),
    ).rejects.toMatchObject({ code: 'VEHICLE_NOT_FOUND' });

    await expect(
      booking.create(oilChangeBody({ serviceTypeId: missing })),
    ).rejects.toMatchObject({ code: 'SERVICE_TYPE_NOT_FOUND' });
  });

  it('rejects overlapping same vehicle with VEHICLE_ALREADY_BOOKED', async () => {
    await booking.create(oilChangeBody());

    await expect(
      booking.create(
        oilChangeBody({ startTime: '2026-09-07T09:30:00+07:00' }),
      ),
    ).rejects.toMatchObject({ code: 'VEHICLE_ALREADY_BOOKED' });
  });

  it('allows adjacent back-to-back half-open intervals', async () => {
    const first = await booking.create(
      oilChangeBody({ startTime: '2026-09-07T10:00:00+07:00' }),
    );
    const second = await booking.create(
      oilChangeBody({ startTime: '2026-09-07T11:00:00+07:00' }),
    );

    expect(first.endTime).toBe(second.startTime);
    expect(first.status).toBe('CONFIRMED');
    expect(second.status).toBe('CONFIRMED');
  });

  it('rejects when no qualified tech remains', async () => {
    await prisma.technician.update({
      where: { id: SEED_IDS.technicians.alexLube },
      data: { isActive: false },
    });

    await expect(booking.create(oilChangeBody())).rejects.toMatchObject({
      code: 'NO_QUALIFIED_TECH',
    });
  });

  it('rejects when no bay of required type remains', async () => {
    await prisma.serviceBay.update({
      where: { id: SEED_IDS.bays.ALN_01 },
      data: { isActive: false },
    });

    await expect(
      booking.create(
        oilChangeBody({
          serviceTypeId: SEED_IDS.serviceTypes.ALIGNMENT,
          startTime: '2026-09-07T09:00:00+07:00',
        }),
      ),
    ).rejects.toMatchObject({ code: 'NO_BAY_AVAILABLE' });
  });

  it('rejects when candidates exist but no free bay+tech pair', async () => {
    const otherVehicleId = randomUUID();
    await prisma.vehicle.create({
      data: {
        id: otherVehicleId,
        customerId: SEED_IDS.customer,
        vin: 'DEMOVIN0000000099',
        make: 'Honda',
        model: 'Civic',
        year: 2021,
      },
    });

    await booking.create(
      oilChangeBody({
        vehicleId: otherVehicleId,
        startTime: '2026-09-07T09:00:00+07:00',
      }),
    );

    await expect(
      booking.create(
        oilChangeBody({ startTime: '2026-09-07T09:00:00+07:00' }),
      ),
    ).rejects.toMatchObject({ code: 'NO_BAY_TECH_COMBINATION' });

    await prisma.appointment.deleteMany({
      where: { vehicleId: otherVehicleId },
    });
    await prisma.vehicle.delete({ where: { id: otherVehicleId } });
  });

  it('rejects identical natural key with DUPLICATE_APPOINTMENT', async () => {
    const body = oilChangeBody({ startTime: '2026-09-07T13:00:00+07:00' });
    await booking.create(body);

    await expect(booking.create(body)).rejects.toMatchObject({
      code: 'DUPLICATE_APPOINTMENT',
    });
  });

  it('parallel creates on overlapping vehicle: exactly one winner', async () => {
    const bodyA = oilChangeBody({ startTime: '2026-09-07T14:00:00+07:00' });
    const bodyB = oilChangeBody({ startTime: '2026-09-07T14:30:00+07:00' });

    const results = await Promise.allSettled([
      booking.create(bodyA),
      booking.create(bodyB),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err = (rejected[0] as PromiseRejectedResult).reason as DomainError;
    expect(err).toBeInstanceOf(DomainError);
    expect(err.code).toBe('VEHICLE_ALREADY_BOOKED');

    const count = await prisma.appointment.count();
    expect(count).toBe(1);
  });

  it('parallel creates competing for same scarce tech: exactly one winner', async () => {
    const otherVehicleId = randomUUID();
    await prisma.vehicle.create({
      data: {
        id: otherVehicleId,
        customerId: SEED_IDS.customer,
        vin: 'DEMOVIN0000000098',
        make: 'Mazda',
        model: '3',
        year: 2020,
      },
    });

    const start = '2026-09-07T15:00:00+07:00';
    const results = await Promise.allSettled([
      booking.create(oilChangeBody({ startTime: start })),
      booking.create(
        oilChangeBody({ vehicleId: otherVehicleId, startTime: start }),
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err = (rejected[0] as PromiseRejectedResult).reason as DomainError;
    expect(err.code).toBe('NO_BAY_TECH_COMBINATION');

    await prisma.appointment.deleteMany();
    await prisma.vehicle.delete({ where: { id: otherVehicleId } });
  });

  it('increments appointments_created_total on successful create', async () => {
    expect(metrics.getCreatedTotal()).toBe(0);
    await booking.create(oilChangeBody());
    expect(metrics.getCreatedTotal()).toBe(1);
    const text = metrics.toPrometheus();
    expect(text).toContain('appointments_created_total 1');
    expect(text).toMatch(/booking_transaction_duration_ms_count 1/);
  });

  it('increments appointments_rejected_total for OUTSIDE_OPERATING_HOURS', async () => {
    await expect(
      booking.create(oilChangeBody({ startTime: '2026-09-05T09:00:00+07:00' })),
    ).rejects.toMatchObject({ code: 'OUTSIDE_OPERATING_HOURS' });

    expect(metrics.getRejectedTotal('OUTSIDE_OPERATING_HOURS')).toBe(1);
    expect(metrics.getCreatedTotal()).toBe(0);
    expect(metrics.toPrometheus()).toContain(
      'appointments_rejected_total{code="OUTSIDE_OPERATING_HOURS"} 1',
    );
  });
});
