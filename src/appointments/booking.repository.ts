import { Injectable } from '@nestjs/common';
import {
  Appointment,
  AppointmentStatus,
  Prisma,
  ServiceBay,
  Technician,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type TxClient = Prisma.TransactionClient;

/** Prisma client or interactive txn — read helpers accept either (NFR-3 shared rules). */
export type DbClient = PrismaService | TxClient;

export type AppointmentAggregate = Appointment & {
  dealership: { id: string; name: string; timezone: string };
  customer: { id: string; name: string; email: string };
  vehicle: {
    id: string;
    vin: string;
    make: string;
    model: string;
    year: number;
  };
  serviceType: {
    id: string;
    code: string;
    name: string;
    durationMinutes: number;
  };
  technician: { id: string; name: string };
  serviceBay: { id: string; code: string; bayType: string };
};

const aggregateInclude = {
  dealership: { select: { id: true, name: true, timezone: true } },
  customer: { select: { id: true, name: true, email: true } },
  vehicle: {
    select: {
      id: true,
      vin: true,
      make: true,
      model: true,
      year: true,
    },
  },
  serviceType: {
    select: {
      id: true,
      code: true,
      name: true,
      durationMinutes: true,
    },
  },
  technician: { select: { id: true, name: true } },
  serviceBay: { select: { id: true, code: true, bayType: true } },
} satisfies Prisma.AppointmentInclude;

/**
 * Persistence helpers for booking txn + shared read capacity/list paths.
 * Raw FOR UPDATE stays here and MUST only be called from the create path.
 */
@Injectable()
export class BookingRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Default read client (no interactive txn). */
  get readClient(): PrismaService {
    return this.prisma;
  }

  async runInTransaction<T>(
    fn: (tx: TxClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn, {
      // Keep txn short; lock wait maps to CONFLICT in the service layer.
      maxWait: 5_000,
      timeout: 10_000,
    });
  }

  findDealership(id: string) {
    return this.prisma.dealership.findUnique({ where: { id } });
  }

  findCustomer(id: string) {
    return this.prisma.customer.findUnique({ where: { id } });
  }

  findVehicle(id: string) {
    return this.prisma.vehicle.findUnique({ where: { id } });
  }

  findServiceType(id: string) {
    return this.prisma.serviceType.findUnique({ where: { id } });
  }

  /** Eligible active bays, ascending id (first-fit order). */
  findEligibleBays(
    db: DbClient,
    dealershipId: string,
    requiredBayType: string,
  ): Promise<ServiceBay[]> {
    return db.serviceBay.findMany({
      where: {
        dealershipId,
        bayType: requiredBayType,
        isActive: true,
      },
      orderBy: { id: 'asc' },
    });
  }

  /** Qualified active techs (required skill), ascending id. */
  findQualifiedTechnicians(
    db: DbClient,
    dealershipId: string,
    requiredSkillId: string,
  ): Promise<Technician[]> {
    return db.technician.findMany({
      where: {
        dealershipId,
        isActive: true,
        technicianSkills: { some: { skillId: requiredSkillId } },
      },
      orderBy: { id: 'asc' },
    });
  }

  /**
   * Mandatory lock order: vehicle → bays ASC → techs ASC.
   * Empty candidate id lists skip that lock step (still lock vehicle).
   * Create path only — availability MUST NOT call this.
   */
  async acquireBookingLocks(
    tx: TxClient,
    vehicleId: string,
    bayIdsAsc: string[],
    techIdsAsc: string[],
  ): Promise<void> {
    await tx.$queryRaw`
      SELECT id FROM vehicles WHERE id = ${vehicleId}::uuid FOR UPDATE
    `;

    if (bayIdsAsc.length > 0) {
      await tx.$queryRaw`
        SELECT id FROM service_bays
        WHERE id IN (${Prisma.join(
          bayIdsAsc.map((id) => Prisma.sql`${id}::uuid`),
        )})
        ORDER BY id
        FOR UPDATE
      `;
    }

    if (techIdsAsc.length > 0) {
      await tx.$queryRaw`
        SELECT id FROM technicians
        WHERE id IN (${Prisma.join(
          techIdsAsc.map((id) => Prisma.sql`${id}::uuid`),
        )})
        ORDER BY id
        FOR UPDATE
      `;
    }
  }

  /** Exact natural key (customer, vehicle, start) — maps to DUPLICATE_APPOINTMENT. */
  async hasExactNaturalKey(
    tx: TxClient,
    customerId: string,
    vehicleId: string,
    startAt: Date,
  ): Promise<boolean> {
    const hit = await tx.appointment.findFirst({
      where: { customerId, vehicleId, startAt },
      select: { id: true },
    });
    return hit !== null;
  }

  /** Half-open overlap; CONFIRMED-only occupancy. */
  async hasVehicleOverlap(
    db: DbClient,
    vehicleId: string,
    start: Date,
    end: Date,
  ): Promise<boolean> {
    const hit = await db.appointment.findFirst({
      where: {
        vehicleId,
        status: AppointmentStatus.CONFIRMED,
        startAt: { lt: end },
        endAt: { gt: start },
      },
      select: { id: true },
    });
    return hit !== null;
  }

  async hasBayOverlap(
    db: DbClient,
    serviceBayId: string,
    start: Date,
    end: Date,
  ): Promise<boolean> {
    const hit = await db.appointment.findFirst({
      where: {
        serviceBayId,
        status: AppointmentStatus.CONFIRMED,
        startAt: { lt: end },
        endAt: { gt: start },
      },
      select: { id: true },
    });
    return hit !== null;
  }

  async hasTechnicianOverlap(
    db: DbClient,
    technicianId: string,
    start: Date,
    end: Date,
  ): Promise<boolean> {
    const hit = await db.appointment.findFirst({
      where: {
        technicianId,
        status: AppointmentStatus.CONFIRMED,
        startAt: { lt: end },
        endAt: { gt: start },
      },
      select: { id: true },
    });
    return hit !== null;
  }

  /**
   * Deterministic first-fit: ascending bay id, then ascending tech id;
   * first pair both free on half-open [start, end). Shared by create + preview.
   */
  async findFirstFitFreePair(
    db: DbClient,
    baysAsc: ServiceBay[],
    techsAsc: Technician[],
    start: Date,
    end: Date,
  ): Promise<{ bay: ServiceBay; tech: Technician } | null> {
    for (const bay of baysAsc) {
      const bayBusy = await this.hasBayOverlap(db, bay.id, start, end);
      if (bayBusy) {
        continue;
      }
      for (const tech of techsAsc) {
        const techBusy = await this.hasTechnicianOverlap(
          db,
          tech.id,
          start,
          end,
        );
        if (techBusy) {
          continue;
        }
        return { bay, tech };
      }
    }
    return null;
  }

  createConfirmed(
    tx: TxClient,
    data: {
      dealershipId: string;
      customerId: string;
      vehicleId: string;
      serviceTypeId: string;
      technicianId: string;
      serviceBayId: string;
      startAt: Date;
      endAt: Date;
    },
  ): Promise<Appointment> {
    return tx.appointment.create({
      data: {
        ...data,
        status: AppointmentStatus.CONFIRMED,
      },
    });
  }

  findAggregateById(id: string): Promise<AppointmentAggregate | null> {
    return this.prisma.appointment.findUnique({
      where: { id },
      include: aggregateInclude,
    });
  }

  /**
   * Appointments for a dealership whose interval intersects half-open local-day
   * UTC window: startAt < dayEnd AND endAt > dayStart.
   */
  private intersectingDayWhere(
    dealershipId: string,
    dayStartUtc: Date,
    dayEndUtc: Date,
  ): Prisma.AppointmentWhereInput {
    return {
      dealershipId,
      startAt: { lt: dayEndUtc },
      endAt: { gt: dayStartUtc },
    };
  }

  countIntersectingLocalDay(
    dealershipId: string,
    dayStartUtc: Date,
    dayEndUtc: Date,
  ): Promise<number> {
    return this.prisma.appointment.count({
      where: this.intersectingDayWhere(dealershipId, dayStartUtc, dayEndUtc),
    });
  }

  findIntersectingLocalDay(
    dealershipId: string,
    dayStartUtc: Date,
    dayEndUtc: Date,
    skip: number,
    take: number,
  ): Promise<AppointmentAggregate[]> {
    return this.prisma.appointment.findMany({
      where: this.intersectingDayWhere(dealershipId, dayStartUtc, dayEndUtc),
      include: aggregateInclude,
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      skip,
      take,
    });
  }
}
