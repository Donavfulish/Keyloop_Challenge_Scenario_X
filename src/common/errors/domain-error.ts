/** Stable product error codes (PRD §14 / Design §3.4; APPOINTMENT_NOT_FOUND per plan 05). */
export type DomainErrorCode =
  | 'VALIDATION_ERROR'
  | 'OUTSIDE_OPERATING_HOURS'
  | 'DEALERSHIP_NOT_FOUND'
  | 'CUSTOMER_NOT_FOUND'
  | 'VEHICLE_NOT_FOUND'
  | 'SERVICE_TYPE_NOT_FOUND'
  | 'APPOINTMENT_NOT_FOUND'
  | 'NO_QUALIFIED_TECH'
  | 'NO_BAY_AVAILABLE'
  | 'NO_BAY_TECH_COMBINATION'
  | 'VEHICLE_ALREADY_BOOKED'
  | 'CONFLICT'
  | 'DUPLICATE_APPOINTMENT';

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

/** HTTP status per Design §3.4 / api-errors.mdc */
export function httpStatusForDomainCode(code: DomainErrorCode): number {
  switch (code) {
    case 'VALIDATION_ERROR':
    case 'OUTSIDE_OPERATING_HOURS':
      return 400;
    case 'DEALERSHIP_NOT_FOUND':
    case 'CUSTOMER_NOT_FOUND':
    case 'VEHICLE_NOT_FOUND':
    case 'SERVICE_TYPE_NOT_FOUND':
    case 'APPOINTMENT_NOT_FOUND':
      return 404;
    case 'NO_QUALIFIED_TECH':
    case 'NO_BAY_AVAILABLE':
    case 'NO_BAY_TECH_COMBINATION':
    case 'VEHICLE_ALREADY_BOOKED':
    case 'CONFLICT':
    case 'DUPLICATE_APPOINTMENT':
      return 409;
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}
