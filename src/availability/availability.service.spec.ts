import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { SEED_IDS } from '../../prisma/seed-ids';
import { BookingRepository } from '../appointments/booking.repository';
import { CLOCK_NOW } from '../common/clock/clock.constants';
import { ClockService } from '../common/clock/clock.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { AvailabilityService } from './availability.service';

loadEnv({ path: resolve(__dirname, '../../.env') });

describe('AvailabilityService (integration)', () => {
  const fixedNow = new Date('2026-09-07T00:00:00.000Z');

  let moduleRef: TestingModule;
  let availability: AvailabilityService;
  let prisma: PrismaService;

  const oilQuery = (
    overrides: Partial<{
      dealershipId: string;
      vehicleId: string;
      serviceTypeId: string;
      startTime: string;
    }> = {},
  ) => ({
    dealershipId: SEED_IDS.dealership,
    vehicleId: SEED_IDS.vehicle,
    serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
    startTime: '2026-09-07T09:00:00+07:00',
    ...overrides,
  });

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        AvailabilityService,
        BookingRepository,
        ClockService,
        { provide: CLOCK_NOW, useValue: () => fixedNow },
      ],
    }).compile();

    availability = moduleRef.get(AvailabilityService);
    prisma = moduleRef.get(PrismaService);
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await moduleRef.close();
  });

  beforeEach(async () => {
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

  it('returns available true with first-fit suggested bay+tech ids', async () => {
    const result = await availability.preview(oilQuery());

    expect(result).toEqual({
      available: true,
      suggestedBayId: SEED_IDS.bays.GEN_01,
      suggestedTechnicianId: SEED_IDS.technicians.alexLube,
    });
  });

  it('returns available false VEHICLE_ALREADY_BOOKED on overlapping vehicle', async () => {
    await prisma.appointment.create({
      data: {
        dealershipId: SEED_IDS.dealership,
        customerId: SEED_IDS.customer,
        vehicleId: SEED_IDS.vehicle,
        serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
        technicianId: SEED_IDS.technicians.alexLube,
        serviceBayId: SEED_IDS.bays.GEN_01,
        status: 'CONFIRMED',
        startAt: new Date('2026-09-07T02:00:00.000Z'),
        endAt: new Date('2026-09-07T03:00:00.000Z'),
      },
    });

    const result = await availability.preview(
      oilQuery({ startTime: '2026-09-07T09:30:00+07:00' }),
    );

    expect(result).toEqual({
      available: false,
      reason: 'VEHICLE_ALREADY_BOOKED',
    });
  });

  it('returns NO_QUALIFIED_TECH when no active skilled tech', async () => {
    await prisma.technician.update({
      where: { id: SEED_IDS.technicians.alexLube },
      data: { isActive: false },
    });

    const result = await availability.preview(oilQuery());
    expect(result).toEqual({
      available: false,
      reason: 'NO_QUALIFIED_TECH',
    });
  });

  it('returns NO_BAY_AVAILABLE when no active bay of required type', async () => {
    await prisma.serviceBay.update({
      where: { id: SEED_IDS.bays.ALN_01 },
      data: { isActive: false },
    });

    const result = await availability.preview(
      oilQuery({
        serviceTypeId: SEED_IDS.serviceTypes.ALIGNMENT,
        startTime: '2026-09-07T09:00:00+07:00',
      }),
    );

    expect(result).toEqual({
      available: false,
      reason: 'NO_BAY_AVAILABLE',
    });
  });

  it('returns NO_BAY_TECH_COMBINATION when candidates exist but none free', async () => {
    const otherVehicleId = randomUUID();
    await prisma.vehicle.create({
      data: {
        id: otherVehicleId,
        customerId: SEED_IDS.customer,
        vin: 'DEMOVIN0000000088',
        make: 'Honda',
        model: 'Civic',
        year: 2021,
      },
    });

    await prisma.appointment.create({
      data: {
        dealershipId: SEED_IDS.dealership,
        customerId: SEED_IDS.customer,
        vehicleId: otherVehicleId,
        serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
        technicianId: SEED_IDS.technicians.alexLube,
        serviceBayId: SEED_IDS.bays.GEN_01,
        status: 'CONFIRMED',
        startAt: new Date('2026-09-07T02:00:00.000Z'),
        endAt: new Date('2026-09-07T03:00:00.000Z'),
      },
    });

    const result = await availability.preview(oilQuery());
    expect(result).toEqual({
      available: false,
      reason: 'NO_BAY_TECH_COMBINATION',
    });

    await prisma.appointment.deleteMany({
      where: { vehicleId: otherVehicleId },
    });
    await prisma.vehicle.delete({ where: { id: otherVehicleId } });
  });

  it('rejects past / outside hours with OUTSIDE_OPERATING_HOURS (not available:false)', async () => {
    await expect(
      availability.preview(
        oilQuery({ startTime: '2026-09-05T09:00:00+07:00' }),
      ),
    ).rejects.toMatchObject({ code: 'OUTSIDE_OPERATING_HOURS' });

    await expect(
      availability.preview(
        oilQuery({
          serviceTypeId: SEED_IDS.serviceTypes.ALIGNMENT,
          startTime: '2026-09-07T16:30:00+07:00',
        }),
      ),
    ).rejects.toMatchObject({ code: 'OUTSIDE_OPERATING_HOURS' });
  });

  it('rejects unknown refs with *_NOT_FOUND', async () => {
    const missing = '00000000-0000-4000-8000-000000000099';

    await expect(
      availability.preview(oilQuery({ dealershipId: missing })),
    ).rejects.toMatchObject({ code: 'DEALERSHIP_NOT_FOUND' });

    await expect(
      availability.preview(oilQuery({ vehicleId: missing })),
    ).rejects.toMatchObject({ code: 'VEHICLE_NOT_FOUND' });

    await expect(
      availability.preview(oilQuery({ serviceTypeId: missing })),
    ).rejects.toMatchObject({ code: 'SERVICE_TYPE_NOT_FOUND' });
  });

  it('treats back-to-back half-open end as free (consistent with create)', async () => {
    await prisma.appointment.create({
      data: {
        dealershipId: SEED_IDS.dealership,
        customerId: SEED_IDS.customer,
        vehicleId: SEED_IDS.vehicle,
        serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
        technicianId: SEED_IDS.technicians.alexLube,
        serviceBayId: SEED_IDS.bays.GEN_01,
        status: 'CONFIRMED',
        startAt: new Date('2026-09-07T03:00:00.000Z'),
        endAt: new Date('2026-09-07T04:00:00.000Z'),
      },
    });

    // Existing ends at 11:00 ICT; preview at 11:00 ICT should be free (half-open).
    const result = await availability.preview(
      oilQuery({ startTime: '2026-09-07T11:00:00+07:00' }),
    );
    expect(result.available).toBe(true);
  });
});
