/**
 * Stable demo IDs — shared by prisma/seed.ts and booking tests / Swagger demos.
 * Hex-valid UUIDs only (prisma-database.mdc).
 */
export const SEED_IDS = {
  skills: {
    LUBE: 'a0000000-0000-4000-8000-000000000001',
    BRAKES: 'a0000000-0000-4000-8000-000000000002',
    ALIGNMENT: 'a0000000-0000-4000-8000-000000000003',
  },
  serviceTypes: {
    OIL_CHANGE: 'b0000000-0000-4000-8000-000000000001',
    BRAKE_INSPECT: 'b0000000-0000-4000-8000-000000000002',
    ALIGNMENT: 'b0000000-0000-4000-8000-000000000003',
  },
  dealership: 'd0000000-0000-4000-8000-000000000001',
  bays: {
    GEN_01: 'e0000000-0000-4000-8000-000000000001',
    GEN_02: 'e0000000-0000-4000-8000-000000000002',
    ALN_01: 'e0000000-0000-4000-8000-000000000003',
  },
  technicians: {
    /** LUBE only — oil-change happy path / NO_QUALIFIED_TECH for brakes */
    alexLube: 'f0000000-0000-4000-8000-000000000001',
    /** BRAKES only — brake inspect happy path */
    baileyBrakes: 'f0000000-0000-4000-8000-000000000002',
    /** ALIGNMENT only — alignment happy path */
    caseyAlign: 'f0000000-0000-4000-8000-000000000003',
  },
  customer: 'c0000000-0000-4000-8000-000000000001',
  vehicle: 'c1000000-0000-4000-8000-000000000001',
} as const;
