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

/**
 * Persistence helpers for the booking interactive transaction.
 * Raw FOR UPDATE stays here (architecture-boundaries / booking-concurrency).
 */
@Injectable()
export class BookingRepository {
  constructor(private readonly prisma: PrismaService) {}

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
    tx: TxClient,
    dealershipId: string,
    requiredBayType: string,
  ): Promise<ServiceBay[]> {
    return tx.serviceBay.findMany({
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
    tx: TxClient,
    dealershipId: string,
    requiredSkillId: string,
  ): Promise<Technician[]> {
    return tx.technician.findMany({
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
    tx: TxClient,
    vehicleId: string,
    start: Date,
    end: Date,
  ): Promise<boolean> {
    const hit = await tx.appointment.findFirst({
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
    tx: TxClient,
    serviceBayId: string,
    start: Date,
    end: Date,
  ): Promise<boolean> {
    const hit = await tx.appointment.findFirst({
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
    tx: TxClient,
    technicianId: string,
    start: Date,
    end: Date,
  ): Promise<boolean> {
    const hit = await tx.appointment.findFirst({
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
      include: {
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
      },
    });
  }
}
