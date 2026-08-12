import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { SEED_IDS } from '../../prisma/seed-ids';
import { assertSingleWinner } from '../../test/helpers/concurrency';
import { CLOCK_NOW } from '../common/clock/clock.constants';
import { ClockService } from '../common/clock/clock.service';
import { BookingMetrics } from '../common/metrics/booking-metrics';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { BookingRepository } from './booking.repository';
import { BookingService } from './booking.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';

loadEnv({ path: resolve(__dirname, '../../.env') });

const SEED_TECH_IDS = Object.values(SEED_IDS.technicians);

/**
 * Integration tests against Compose Postgres (DATABASE_URL).
 * Requires migrate + seed. Cleans appointments + temp fixtures between cases.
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

  async function createTempVehicle(vinSuffix: string): Promise<string> {
    const id = randomUUID();
    await prisma.vehicle.create({
      data: {
        id,
        customerId: SEED_IDS.customer,
        vin: `DEMOVIN0000000${vinSuffix}`,
        make: 'Honda',
        model: 'Civic',
        year: 2021,
      },
    });
    return id;
  }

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
    await prisma.technicianSkill.deleteMany({
      where: { technicianId: { notIn: [...SEED_TECH_IDS] } },
    });
    await prisma.technician.deleteMany({
      where: { id: { notIn: [...SEED_TECH_IDS] } },
    });
    await prisma.vehicle.deleteMany({
      where: { id: { not: SEED_IDS.vehicle } },
    });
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

  it('creates ALIGNMENT with matching ALIGNMENT bay + skill (first-fit)', async () => {
    const created = await booking.create(
      oilChangeBody({
        serviceTypeId: SEED_IDS.serviceTypes.ALIGNMENT,
        startTime: '2026-09-07T09:00:00+07:00',
      }),
    );

    expect(created.status).toBe('CONFIRMED');
    expect(created.serviceBay.id).toBe(SEED_IDS.bays.ALN_01);
    expect(created.technician.id).toBe(SEED_IDS.technicians.caseyAlign);
    expect(created.serviceType.durationMinutes).toBe(90);
    expect(created.endTime).toBe('2026-09-07T03:30:00.000Z');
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

    expect(await prisma.appointment.count()).toBe(0);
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

    expect(await prisma.appointment.count()).toBe(1);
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
    expect(await prisma.appointment.count()).toBe(0);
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
    expect(await prisma.appointment.count()).toBe(0);
  });

  it('rejects when candidates exist but no free bay+tech pair', async () => {
    const otherVehicleId = await createTempVehicle('099');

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

    expect(await prisma.appointment.count()).toBe(1);
  });

  it('rejects identical natural key with DUPLICATE_APPOINTMENT', async () => {
    const body = oilChangeBody({ startTime: '2026-09-07T13:00:00+07:00' });
    await booking.create(body);

    await expect(booking.create(body)).rejects.toMatchObject({
      code: 'DUPLICATE_APPOINTMENT',
    });
    expect(await prisma.appointment.count()).toBe(1);
  });

  it('parallel creates on overlapping vehicle: exactly one winner', async () => {
    const bodyA = oilChangeBody({ startTime: '2026-09-07T14:00:00+07:00' });
    const bodyB = oilChangeBody({ startTime: '2026-09-07T14:30:00+07:00' });

    const results = await Promise.allSettled([
      booking.create(bodyA),
      booking.create(bodyB),
    ]);

    assertSingleWinner(results, 'VEHICLE_ALREADY_BOOKED');
    expect(await prisma.appointment.count()).toBe(1);
  });

  it('parallel creates competing for same scarce tech: exactly one winner', async () => {
    const otherVehicleId = await createTempVehicle('098');

    const start = '2026-09-07T15:00:00+07:00';
    const results = await Promise.allSettled([
      booking.create(oilChangeBody({ startTime: start })),
      booking.create(
        oilChangeBody({ vehicleId: otherVehicleId, startTime: start }),
      ),
    ]);

    assertSingleWinner(results, 'NO_BAY_TECH_COMBINATION');
    expect(await prisma.appointment.count()).toBe(1);
  });

  it('parallel creates competing for same scarce bay: exactly one winner', async () => {
    // One GENERAL bay + two LUBE techs → bay is the scarce resource.
    await prisma.serviceBay.update({
      where: { id: SEED_IDS.bays.GEN_02 },
      data: { isActive: false },
    });
    const extraTechId = randomUUID();
    await prisma.technician.create({
      data: {
        id: extraTechId,
        dealershipId: SEED_IDS.dealership,
        name: 'Extra Lube',
        isActive: true,
        technicianSkills: {
          create: { skillId: SEED_IDS.skills.LUBE },
        },
      },
    });
    const otherVehicleId = await createTempVehicle('097');

    const start = '2026-09-07T12:00:00+07:00';
    const results = await Promise.allSettled([
      booking.create(oilChangeBody({ startTime: start })),
      booking.create(
        oilChangeBody({ vehicleId: otherVehicleId, startTime: start }),
      ),
    ]);

    // Bay still in candidate set but occupied → NO_BAY_TECH_COMBINATION (Design §3.2).
    assertSingleWinner(results, 'NO_BAY_TECH_COMBINATION');
    expect(await prisma.appointment.count()).toBe(1);
  });

  it('parallel identical natural key: exactly one insert + DUPLICATE_APPOINTMENT', async () => {
    const body = oilChangeBody({ startTime: '2026-09-07T08:00:00+07:00' });

    const results = await Promise.allSettled([
      booking.create(body),
      booking.create(body),
    ]);

    assertSingleWinner(results, 'DUPLICATE_APPOINTMENT');
    expect(await prisma.appointment.count()).toBe(1);
  });

  it('N≥3 parallel overlapping same vehicle: exactly one winner', async () => {
    const bodies = [
      oilChangeBody({ startTime: '2026-09-07T09:00:00+07:00' }),
      oilChangeBody({ startTime: '2026-09-07T09:15:00+07:00' }),
      oilChangeBody({ startTime: '2026-09-07T09:30:00+07:00' }),
    ];

    const results = await Promise.allSettled(
      bodies.map((body) => booking.create(body)),
    );

    assertSingleWinner(results, 'VEHICLE_ALREADY_BOOKED');
    expect(await prisma.appointment.count()).toBe(1);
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
