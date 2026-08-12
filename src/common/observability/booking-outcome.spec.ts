import { DomainErrorCode } from '../errors/domain-error';
import { bookingOutcomeForCode } from './booking-outcome';

describe('bookingOutcomeForCode', () => {
  it.each<[DomainErrorCode, string]>([
    ['OUTSIDE_OPERATING_HOURS', 'validation'],
    ['VALIDATION_ERROR', 'validation'],
    ['VEHICLE_NOT_FOUND', 'not_found'],
    ['APPOINTMENT_NOT_FOUND', 'not_found'],
    ['DUPLICATE_APPOINTMENT', 'conflict'],
    ['VEHICLE_ALREADY_BOOKED', 'conflict'],
    ['NO_BAY_TECH_COMBINATION', 'conflict'],
  ])('maps %s → %s', (code, outcome) => {
    expect(bookingOutcomeForCode(code)).toBe(outcome);
  });
});
