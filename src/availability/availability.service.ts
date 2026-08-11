import { Injectable } from '@nestjs/common';
import { ClockService } from '../common/clock/clock.service';
import { DomainError } from '../common/errors/domain-error';
import { BookingRepository } from '../appointments/booking.repository';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import {
  AvailabilityReason,
  AvailabilityResponseDto,
} from './dto/availability-response.dto';

/**
 * Read-only capacity preview — Design §3.3.
 * Shares eligibility / overlap / first-fit with booking; never FOR UPDATE / writes.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly bookingRepo: BookingRepository,
    private readonly clock: ClockService,
  ) {}

  async preview(query: AvailabilityQueryDto): Promise<AvailabilityResponseDto> {
    const dealership = await this.bookingRepo.findDealership(query.dealershipId);
    if (!dealership) {
      throw new DomainError(
        'DEALERSHIP_NOT_FOUND',
        `Dealership ${query.dealershipId} not found`,
      );
    }

    const vehicle = await this.bookingRepo.findVehicle(query.vehicleId);
    if (!vehicle) {
      throw new DomainError(
        'VEHICLE_NOT_FOUND',
        `Vehicle ${query.vehicleId} not found`,
      );
    }

    const serviceType = await this.bookingRepo.findServiceType(
      query.serviceTypeId,
    );
    if (!serviceType) {
      throw new DomainError(
        'SERVICE_TYPE_NOT_FOUND',
        `Service type ${query.serviceTypeId} not found`,
      );
    }

    const start = this.clock.parseStart(query.startTime);
    const hours = this.clock.evaluateBookableInterval(
      start,
      serviceType.durationMinutes,
    );
    if (!hours.ok) {
      throw new DomainError(hours.code, hours.message);
    }
    const { end } = hours;

    const db = this.bookingRepo.readClient;

    const vehicleBusy = await this.bookingRepo.hasVehicleOverlap(
      db,
      query.vehicleId,
      start,
      end,
    );
    if (vehicleBusy) {
      return this.unavailable('VEHICLE_ALREADY_BOOKED');
    }

    const bays = await this.bookingRepo.findEligibleBays(
      db,
      query.dealershipId,
      serviceType.requiredBayType,
    );
    const techs = await this.bookingRepo.findQualifiedTechnicians(
      db,
      query.dealershipId,
      serviceType.requiredSkillId,
    );

    if (techs.length === 0) {
      return this.unavailable('NO_QUALIFIED_TECH');
    }
    if (bays.length === 0) {
      return this.unavailable('NO_BAY_AVAILABLE');
    }

    const pair = await this.bookingRepo.findFirstFitFreePair(
      db,
      bays,
      techs,
      start,
      end,
    );
    if (!pair) {
      return this.unavailable('NO_BAY_TECH_COMBINATION');
    }

    return {
      available: true,
      suggestedBayId: pair.bay.id,
      suggestedTechnicianId: pair.tech.id,
    };
  }

  private unavailable(reason: AvailabilityReason): AvailabilityResponseDto {
    return { available: false, reason };
  }
}
