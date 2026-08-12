import { DomainErrorCode } from '../errors/domain-error';

/** Design §7.1 booking create outcome taxonomy. */
export type BookingOutcome =
  | 'created'
  | 'conflict'
  | 'validation'
  | 'not_found';

export function bookingOutcomeForCode(code: DomainErrorCode): BookingOutcome {
  switch (code) {
    case 'VALIDATION_ERROR':
    case 'OUTSIDE_OPERATING_HOURS':
      return 'validation';
    case 'DEALERSHIP_NOT_FOUND':
    case 'CUSTOMER_NOT_FOUND':
    case 'VEHICLE_NOT_FOUND':
    case 'SERVICE_TYPE_NOT_FOUND':
    case 'APPOINTMENT_NOT_FOUND':
      return 'not_found';
    case 'NO_QUALIFIED_TECH':
    case 'NO_BAY_AVAILABLE':
    case 'NO_BAY_TECH_COMBINATION':
    case 'VEHICLE_ALREADY_BOOKED':
    case 'CONFLICT':
    case 'DUPLICATE_APPOINTMENT':
      return 'conflict';
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}
