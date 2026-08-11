/** Dealership TZ and operating window (PRD §7 #6–7; app-layer only). */
export const DEALERSHIP_TIMEZONE = 'Asia/Ho_Chi_Minh';

export const OPEN_LOCAL = { hour: 8, minute: 0 } as const;
export const CLOSE_LOCAL = { hour: 17, minute: 0 } as const;

/** Luxon weekday: 1 = Monday … 7 = Sunday. Operating days Mon–Fri. */
export const OPERATING_WEEKDAYS = new Set([1, 2, 3, 4, 5]);

export const CLOCK_NOW = Symbol('CLOCK_NOW');

export type ClockNow = () => Date;
