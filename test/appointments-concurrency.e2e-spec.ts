import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import request from 'supertest';
import { App } from 'supertest/types';
import { SEED_IDS } from '../prisma/seed-ids';
import { AppModule } from '../src/app.module';
import { DomainExceptionFilter } from '../src/common/errors/domain-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

loadEnv({ path: resolve(__dirname, '../.env') });

/**
 * HTTP concurrency proof — needs Postgres + migrate + seed + .env (DATABASE_URL).
 * Uses the same ValidationPipe + DomainExceptionFilter wiring as main.ts.
 */
describe('POST /appointments concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const oilBody = (startTime: string) => ({
    dealershipId: SEED_IDS.dealership,
    customerId: SEED_IDS.customer,
    vehicleId: SEED_IDS.vehicle,
    serviceTypeId: SEED_IDS.serviceTypes.OIL_CHANGE,
    startTime,
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await prisma.appointment.deleteMany();
  });

  it('parallel overlapping POST: single 201 and single 409 with code', async () => {
    const server = app.getHttpServer();
    const [resA, resB] = await Promise.all([
      request(server)
        .post('/appointments')
        .send(oilBody('2026-09-07T14:00:00+07:00')),
      request(server)
        .post('/appointments')
        .send(oilBody('2026-09-07T14:30:00+07:00')),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winner = resA.status === 201 ? resA : resB;
    const loser = resA.status === 409 ? resA : resB;

    expect(winner.body).toMatchObject({ status: 'CONFIRMED' });
    expect(loser.body).toEqual(
      expect.objectContaining({
        code: 'VEHICLE_ALREADY_BOOKED',
        message: expect.any(String),
      }),
    );
    expect(Object.keys(loser.body).sort()).toEqual(['code', 'message']);

    expect(await prisma.appointment.count()).toBe(1);
  });
});
