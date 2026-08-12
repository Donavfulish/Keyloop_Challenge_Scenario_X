import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClockService } from '../common/clock/clock.service';
import { DEALERSHIP_TIMEZONE } from '../common/clock/clock.constants';
import { DomainError } from '../common/errors/domain-error';
import { BookingMetrics } from '../common/metrics/booking-metrics';
import { bookingOutcomeForCode } from '../common/observability/booking-outcome';
import { getRequestId } from '../common/request-id/request-id.als';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { AppointmentCreatedDto } from './dto/appointment-created.dto';
import { ListAppointmentsQueryDto } from './dto/list-appointments-query.dto';
import { AppointmentListResponseDto } from './dto/appointment-list-response.dto';
import {
  BookingRepository,
  AppointmentAggregate,
  TxClient,
} from './booking.repository';
import {
  LIST_DEFAULT_LIMIT,
  LIST_DEFAULT_PAGE,
} from './list-pagination.constants';

const CREATE_ROUTE = 'POST /appointments';

/**
 * Booking + appointment reads — Design §3.1 / §3.3.
 * Controllers stay thin; locks / overlap / first-fit live here + repository.
 * FOR UPDATE only on create path.
 */
@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly bookingRepo: BookingRepository,
    private readonly clock: ClockService,
    private readonly bookingMetrics: BookingMetrics,
  ) {}

  async create(dto: CreateAppointmentDto): Promise<AppointmentCreatedDto> {
    const started = Date.now();
    try {
      const created = await this.createAttempt(dto);
      this.emitCreateSuccess(dto, created, Date.now() - started);
      return created;
    } catch (err) {
      this.emitCreateFailure(dto, err, Date.now() - started);
      throw err;
    }
  }

  /** Core create path — lock order / capacity unchanged; observability wraps this. */
  private async createAttempt(
    dto: CreateAppointmentDto,
  ): Promise<AppointmentCreatedDto> {
    const dealership = await this.bookingRepo.findDealership(dto.dealershipId);
    if (!dealership) {
      throw new DomainError(
        'DEALERSHIP_NOT_FOUND',
        `Dealership ${dto.dealershipId} not found`,
      );
    }

    const customer = await this.bookingRepo.findCustomer(dto.customerId);
    if (!customer) {
      throw new DomainError(
        'CUSTOMER_NOT_FOUND',
        `Customer ${dto.customerId} not found`,
      );
    }

    const vehicle = await this.bookingRepo.findVehicle(dto.vehicleId);
    if (!vehicle) {
      throw new DomainError(
        'VEHICLE_NOT_FOUND',
        `Vehicle ${dto.vehicleId} not found`,
      );
    }

    const serviceType = await this.bookingRepo.findServiceType(
      dto.serviceTypeId,
    );
    if (!serviceType) {
      throw new DomainError(
        'SERVICE_TYPE_NOT_FOUND',
        `Service type ${dto.serviceTypeId} not found`,
      );
    }

    // Clock owns TZ / past / hours — no ad-hoc Asia/Ho_Chi_Minh math here.
    const start = this.clock.parseStart(dto.startTime);
    const hours = this.clock.evaluateBookableInterval(
      start,
      serviceType.durationMinutes,
    );
    if (!hours.ok) {
      throw new DomainError(hours.code, hours.message);
    }
    const { end } = hours;

    let appointmentId: string;
    try {
      appointmentId = await this.bookingRepo.runInTransaction(async (tx) =>
        this.confirmInsideTransaction(tx, {
          dealershipId: dto.dealershipId,
          customerId: dto.customerId,
          vehicleId: dto.vehicleId,
          serviceTypeId: serviceType.id,
          requiredBayType: serviceType.requiredBayType,
          requiredSkillId: serviceType.requiredSkillId,
          start,
          end,
        }),
      );
    } catch (err) {
      this.rethrowPersistenceConflicts(err);
    }

    const aggregate = await this.bookingRepo.findAggregateById(appointmentId);
    if (!aggregate) {
      // Should not happen after successful insert; surface as conflict.
      throw new DomainError(
        'CONFLICT',
        'Appointment was created but could not be reloaded',
      );
    }
    return this.toCreatedDto(aggregate);
  }

  private emitCreateSuccess(
    dto: CreateAppointmentDto,
    created: AppointmentCreatedDto,
    durationMs: number,
  ): void {
    this.bookingMetrics.recordCreated();
    this.bookingMetrics.recordDuration(durationMs);
    this.logger.log({
      requestId: getRequestId() ?? 'unknown',
      route: CREATE_ROUTE,
      dealershipId: dto.dealershipId,
      vehicleId: dto.vehicleId,
      appointmentId: created.id,
      outcome: 'created',
      durationMs,
      bayId: created.serviceBay.id,
      technicianId: created.technician.id,
    });
  }

  private emitCreateFailure(
    dto: CreateAppointmentDto,
    err: unknown,
    durationMs: number,
  ): void {
    if (!(err instanceof DomainError)) {
      return;
    }
    this.bookingMetrics.recordRejected(err.code);
    this.bookingMetrics.recordDuration(durationMs);
    this.logger.log({
      requestId: getRequestId() ?? 'unknown',
      route: CREATE_ROUTE,
      dealershipId: dto.dealershipId,
      vehicleId: dto.vehicleId,
      outcome: bookingOutcomeForCode(err.code),
      errorCode: err.code,
      durationMs,
    });
  }

  /** GET /appointments/:id — Design §3.3. */
  async findById(id: string): Promise<AppointmentCreatedDto> {
    const aggregate = await this.bookingRepo.findAggregateById(id);
    if (!aggregate) {
      throw new DomainError(
        'APPOINTMENT_NOT_FOUND',
        `Appointment ${id} not found`,
      );
    }
    return this.toCreatedDto(aggregate);
  }

  /** GET /appointments list-by-day — Design §3.3 / §10. */
  async listByDay(
    query: ListAppointmentsQueryDto,
  ): Promise<AppointmentListResponseDto> {
    const dealership = await this.bookingRepo.findDealership(query.dealershipId);
    if (!dealership) {
      throw new DomainError(
        'DEALERSHIP_NOT_FOUND',
        `Dealership ${query.dealershipId} not found`,
      );
    }

    const page = query.page ?? LIST_DEFAULT_PAGE;
    const limit = query.limit ?? LIST_DEFAULT_LIMIT;
    const { startUtc, endUtc } = this.clock.localDayUtcBounds(query.date);

    const [total, rows] = await Promise.all([
      this.bookingRepo.countIntersectingLocalDay(
        query.dealershipId,
        startUtc,
        endUtc,
      ),
      this.bookingRepo.findIntersectingLocalDay(
        query.dealershipId,
        startUtc,
        endUtc,
        (page - 1) * limit,
        limit,
      ),
    ]);

    return {
      items: rows.map((row) => this.toCreatedDto(row)),
      page,
      limit,
      total,
    };
  }

  /**
   * Inside interactive txn: candidates → FOR UPDATE (vehicle→bays→techs) →
   * vehicle overlap → first-fit → insert CONFIRMED.
   */
  private async confirmInsideTransaction(
    tx: TxClient,
    args: {
      dealershipId: string;
      customerId: string;
      vehicleId: string;
      serviceTypeId: string;
      requiredBayType: string;
      requiredSkillId: string;
      start: Date;
      end: Date;
    },
  ): Promise<string> {
    const bays = await this.bookingRepo.findEligibleBays(
      tx,
      args.dealershipId,
      args.requiredBayType,
    );
    const techs = await this.bookingRepo.findQualifiedTechnicians(
      tx,
      args.dealershipId,
      args.requiredSkillId,
    );

    const bayIds = bays.map((b) => b.id);
    const techIds = techs.map((t) => t.id);

    await this.bookingRepo.acquireBookingLocks(
      tx,
      args.vehicleId,
      bayIds,
      techIds,
    );

    // Identical natural key vs overlapping different start — do not collapse codes.
    const duplicateKey = await this.bookingRepo.hasExactNaturalKey(
      tx,
      args.customerId,
      args.vehicleId,
      args.start,
    );
    if (duplicateKey) {
      throw new DomainError(
        'DUPLICATE_APPOINTMENT',
        'An appointment already exists for this customer, vehicle, and start time',
      );
    }

    // Prefer vehicle conflict after locks, before allocation insert.
    const vehicleBusy = await this.bookingRepo.hasVehicleOverlap(
      tx,
      args.vehicleId,
      args.start,
      args.end,
    );
    if (vehicleBusy) {
      throw new DomainError(
        'VEHICLE_ALREADY_BOOKED',
        'Vehicle already has a CONFIRMED appointment overlapping this interval',
      );
    }

    // Design §3.2: empty candidate set vs no free pair differentiation.
    if (techs.length === 0) {
      throw new DomainError(
        'NO_QUALIFIED_TECH',
        'No active technician with the required skill at this dealership',
      );
    }
    if (bays.length === 0) {
      throw new DomainError(
        'NO_BAY_AVAILABLE',
        'No active service bay of the required type at this dealership',
      );
    }

    const pair = await this.bookingRepo.findFirstFitFreePair(
      tx,
      bays,
      techs,
      args.start,
      args.end,
    );
    if (!pair) {
      throw new DomainError(
        'NO_BAY_TECH_COMBINATION',
        'Eligible bays and technicians exist but no free bay+tech pair for the interval',
      );
    }

    try {
      const created = await this.bookingRepo.createConfirmed(tx, {
        dealershipId: args.dealershipId,
        customerId: args.customerId,
        vehicleId: args.vehicleId,
        serviceTypeId: args.serviceTypeId,
        technicianId: pair.tech.id,
        serviceBayId: pair.bay.id,
        startAt: args.start,
        endAt: args.end,
      });
      return created.id;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new DomainError(
          'DUPLICATE_APPOINTMENT',
          'An appointment already exists for this customer, vehicle, and start time',
        );
      }
      throw err;
    }
  }

  private rethrowPersistenceConflicts(err: unknown): never {
    if (err instanceof DomainError) {
      throw err;
    }
    // Prisma interactive txn / lock wait timeout → CONFLICT (Design §3.2).
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      (err.code === 'P2028' || err.code === 'P2034')
    ) {
      throw new DomainError(
        'CONFLICT',
        'Booking transaction could not complete due to a lock or write conflict',
      );
    }
    if (err instanceof Error && /timed out/i.test(err.message)) {
      throw new DomainError(
        'CONFLICT',
        'Booking transaction could not complete due to a lock or write conflict',
      );
    }
    throw err;
  }

  private toCreatedDto(a: AppointmentAggregate): AppointmentCreatedDto {
    return {
      id: a.id,
      status: 'CONFIRMED',
      startTime: a.startAt.toISOString(),
      endTime: a.endAt.toISOString(),
      timezone: DEALERSHIP_TIMEZONE,
      dealership: a.dealership,
      customer: a.customer,
      vehicle: a.vehicle,
      serviceType: a.serviceType,
      technician: a.technician,
      serviceBay: a.serviceBay,
    };
  }
}
