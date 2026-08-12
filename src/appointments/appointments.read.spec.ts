import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { SEED_IDS } from '../../prisma/seed-ids';
import { CLOCK_NOW } from '../common/clock/clock.constants';
import { ClockService } from '../common/clock/clock.service';
import { BookingMetrics } from '../common/metrics/booking-metrics';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { BookingRepository } from './booking.repository';
import { BookingService } from './booking.service';

loadEnv({ path: resolve(__dirname, '../../.env') });

describe('BookingService reads (get + list)', () => {
  const fixedNow = new Date('2026-09-07T00:00:00.000Z');

  let moduleRef: TestingModule;
  let booking: BookingService;
  let prisma: PrismaService;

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
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await moduleRef.close();
  });

  beforeEach(async () => {
    await prisma.appointment.deleteMany();
  });

  it('findById returns aggregate after create', async () => {
    const created = await booking.create({
      dealershipId: SEED_IDS.dealership,
      customerId: SEED_IDS.customer,
      vehicleId: SEED_IDS.vehicle,
      serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
      startTime: '2026-09-07T09:00:00+07:00',
    });

    const got = await booking.findById(created.id);
    expect(got).toEqual(created);
  });

  it('findById throws APPOINTMENT_NOT_FOUND for unknown id', async () => {
    await expect(
      booking.findById('00000000-0000-4000-8000-000000000099'),
    ).rejects.toMatchObject({ code: 'APPOINTMENT_NOT_FOUND' });
  });

  it('listByDay returns appointments intersecting local day with pagination', async () => {
    const a = await booking.create({
      dealershipId: SEED_IDS.dealership,
      customerId: SEED_IDS.customer,
      vehicleId: SEED_IDS.vehicle,
      serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
      startTime: '2026-09-07T09:00:00+07:00',
    });
    const b = await booking.create({
      dealershipId: SEED_IDS.dealership,
      customerId: SEED_IDS.customer,
      vehicleId: SEED_IDS.vehicle,
      serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
      startTime: '2026-09-07T11:00:00+07:00',
    });

    const page1 = await booking.listByDay({
      dealershipId: SEED_IDS.dealership,
      date: '2026-09-07',
      page: 1,
      limit: 1,
    });
    expect(page1.total).toBe(2);
    expect(page1.page).toBe(1);
    expect(page1.limit).toBe(1);
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0].id).toBe(a.id);

    const page2 = await booking.listByDay({
      dealershipId: SEED_IDS.dealership,
      date: '2026-09-07',
      page: 2,
      limit: 1,
    });
    expect(page2.items[0].id).toBe(b.id);

    const otherDay = await booking.listByDay({
      dealershipId: SEED_IDS.dealership,
      date: '2026-09-08',
      page: 1,
      limit: 20,
    });
    expect(otherDay).toEqual({ items: [], page: 1, limit: 20, total: 0 });
  });

  it('listByDay includes appointment spanning local midnight via intersect', async () => {
    // Operating hours forbid bookable midnight spans; fixture via Prisma for list window.
    const id = randomUUID();
    await prisma.appointment.create({
      data: {
        id,
        dealershipId: SEED_IDS.dealership,
        customerId: SEED_IDS.customer,
        vehicleId: SEED_IDS.vehicle,
        serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
        technicianId: SEED_IDS.technicians.alexLube,
        serviceBayId: SEED_IDS.bays.GEN_01,
        status: 'CONFIRMED',
        // Local 23:30 ICT Sept 7 → 00:30 ICT Sept 8
        startAt: new Date('2026-09-07T16:30:00.000Z'),
        endAt: new Date('2026-09-07T17:30:00.000Z'),
      },
    });

    const day7 = await booking.listByDay({
      dealershipId: SEED_IDS.dealership,
      date: '2026-09-07',
      page: 1,
      limit: 20,
    });
    const day8 = await booking.listByDay({
      dealershipId: SEED_IDS.dealership,
      date: '2026-09-08',
      page: 1,
      limit: 20,
    });

    expect(day7.items.map((i) => i.id)).toContain(id);
    expect(day8.items.map((i) => i.id)).toContain(id);
  });

  it('listByDay rejects unknown dealership', async () => {
    await expect(
      booking.listByDay({
        dealershipId: '00000000-0000-4000-8000-000000000099',
        date: '2026-09-07',
      }),
    ).rejects.toMatchObject({ code: 'DEALERSHIP_NOT_FOUND' });
  });
});
