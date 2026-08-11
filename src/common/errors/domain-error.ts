/** Stable product error codes (PRD §14 / Design §3.4). HTTP mapping lives in later plans. */
export type DomainErrorCode =
  | 'VALIDATION_ERROR'
  | 'OUTSIDE_OPERATING_HOURS'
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
