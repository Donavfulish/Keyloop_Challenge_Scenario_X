/**
 * In-repo demo seed — SYSTEM_DESIGN.md §4.2 / §4.4, plans/02-schema-seed-plan.md
 * Idempotent via upsert (fixed UUIDs + unique codes). Zero appointments by default.
 *
 * Re-run: `npx prisma db seed` or `npm run prisma:seed`
 * Full refresh: `npx prisma migrate reset` (drops DB, re-applies migrations, seeds)
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/** Stable demo IDs — document in README for later Swagger demos */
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

async function main() {
  // Skills
  await prisma.skill.upsert({
    where: { code: 'LUBE' },
    update: {},
    create: { id: SEED_IDS.skills.LUBE, code: 'LUBE' },
  });
  await prisma.skill.upsert({
    where: { code: 'BRAKES' },
    update: {},
    create: { id: SEED_IDS.skills.BRAKES, code: 'BRAKES' },
  });
  await prisma.skill.upsert({
    where: { code: 'ALIGNMENT' },
    update: {},
    create: { id: SEED_IDS.skills.ALIGNMENT, code: 'ALIGNMENT' },
  });

  // Service types (PRD §10 / Design §4.2 — exactly three)
  await prisma.serviceType.upsert({
    where: { code: 'OIL_CHANGE' },
    update: {
      name: 'Oil & filter change',
      durationMinutes: 60,
      requiredSkillId: SEED_IDS.skills.LUBE,
      requiredBayType: 'GENERAL',
    },
    create: {
      id: SEED_IDS.serviceTypes.OIL_CHANGE,
      code: 'OIL_CHANGE',
      name: 'Oil & filter change',
      durationMinutes: 60,
      requiredSkillId: SEED_IDS.skills.LUBE,
      requiredBayType: 'GENERAL',
    },
  });
  await prisma.serviceType.upsert({
    where: { code: 'BRAKE_INSPECT' },
    update: {
      name: 'Brake inspection',
      durationMinutes: 60,
      requiredSkillId: SEED_IDS.skills.BRAKES,
      requiredBayType: 'GENERAL',
    },
    create: {
      id: SEED_IDS.serviceTypes.BRAKE_INSPECT,
      code: 'BRAKE_INSPECT',
      name: 'Brake inspection',
      durationMinutes: 60,
      requiredSkillId: SEED_IDS.skills.BRAKES,
      requiredBayType: 'GENERAL',
    },
  });
  await prisma.serviceType.upsert({
    where: { code: 'ALIGNMENT' },
    update: {
      name: 'Wheel alignment',
      durationMinutes: 90,
      requiredSkillId: SEED_IDS.skills.ALIGNMENT,
      requiredBayType: 'ALIGNMENT',
    },
    create: {
      id: SEED_IDS.serviceTypes.ALIGNMENT,
      code: 'ALIGNMENT',
      name: 'Wheel alignment',
      durationMinutes: 90,
      requiredSkillId: SEED_IDS.skills.ALIGNMENT,
      requiredBayType: 'ALIGNMENT',
    },
  });

  // Primary dealership
  await prisma.dealership.upsert({
    where: { id: SEED_IDS.dealership },
    update: {
      name: 'Keyloop Demo Dealership HCMC',
      timezone: 'Asia/Ho_Chi_Minh',
      isActive: true,
    },
    create: {
      id: SEED_IDS.dealership,
      name: 'Keyloop Demo Dealership HCMC',
      timezone: 'Asia/Ho_Chi_Minh',
      isActive: true,
    },
  });

  // Bays: ≥1 GENERAL + ≥1 ALIGNMENT (extra GENERAL for bay-capacity demos)
  await prisma.serviceBay.upsert({
    where: {
      dealershipId_code: { dealershipId: SEED_IDS.dealership, code: 'GEN-01' },
    },
    update: { bayType: 'GENERAL', isActive: true },
    create: {
      id: SEED_IDS.bays.GEN_01,
      dealershipId: SEED_IDS.dealership,
      code: 'GEN-01',
      bayType: 'GENERAL',
      isActive: true,
    },
  });
  await prisma.serviceBay.upsert({
    where: {
      dealershipId_code: { dealershipId: SEED_IDS.dealership, code: 'GEN-02' },
    },
    update: { bayType: 'GENERAL', isActive: true },
    create: {
      id: SEED_IDS.bays.GEN_02,
      dealershipId: SEED_IDS.dealership,
      code: 'GEN-02',
      bayType: 'GENERAL',
      isActive: true,
    },
  });
  await prisma.serviceBay.upsert({
    where: {
      dealershipId_code: { dealershipId: SEED_IDS.dealership, code: 'ALN-01' },
    },
    update: { bayType: 'ALIGNMENT', isActive: true },
    create: {
      id: SEED_IDS.bays.ALN_01,
      dealershipId: SEED_IDS.dealership,
      code: 'ALN-01',
      bayType: 'ALIGNMENT',
      isActive: true,
    },
  });

  // Technicians with distinct skill coverage
  await prisma.technician.upsert({
    where: { id: SEED_IDS.technicians.alexLube },
    update: { name: 'Alex Lube', isActive: true },
    create: {
      id: SEED_IDS.technicians.alexLube,
      dealershipId: SEED_IDS.dealership,
      name: 'Alex Lube',
      isActive: true,
    },
  });
  await prisma.technician.upsert({
    where: { id: SEED_IDS.technicians.baileyBrakes },
    update: { name: 'Bailey Brakes', isActive: true },
    create: {
      id: SEED_IDS.technicians.baileyBrakes,
      dealershipId: SEED_IDS.dealership,
      name: 'Bailey Brakes',
      isActive: true,
    },
  });
  await prisma.technician.upsert({
    where: { id: SEED_IDS.technicians.caseyAlign },
    update: { name: 'Casey Alignment', isActive: true },
    create: {
      id: SEED_IDS.technicians.caseyAlign,
      dealershipId: SEED_IDS.dealership,
      name: 'Casey Alignment',
      isActive: true,
    },
  });

  await prisma.technicianSkill.upsert({
    where: {
      technicianId_skillId: {
        technicianId: SEED_IDS.technicians.alexLube,
        skillId: SEED_IDS.skills.LUBE,
      },
    },
    update: {},
    create: {
      technicianId: SEED_IDS.technicians.alexLube,
      skillId: SEED_IDS.skills.LUBE,
    },
  });
  await prisma.technicianSkill.upsert({
    where: {
      technicianId_skillId: {
        technicianId: SEED_IDS.technicians.baileyBrakes,
        skillId: SEED_IDS.skills.BRAKES,
      },
    },
    update: {},
    create: {
      technicianId: SEED_IDS.technicians.baileyBrakes,
      skillId: SEED_IDS.skills.BRAKES,
    },
  });
  await prisma.technicianSkill.upsert({
    where: {
      technicianId_skillId: {
        technicianId: SEED_IDS.technicians.caseyAlign,
        skillId: SEED_IDS.skills.ALIGNMENT,
      },
    },
    update: {},
    create: {
      technicianId: SEED_IDS.technicians.caseyAlign,
      skillId: SEED_IDS.skills.ALIGNMENT,
    },
  });

  // Customer + vehicle (synthetic VIN seed metadata only)
  await prisma.customer.upsert({
    where: { id: SEED_IDS.customer },
    update: { name: 'Demo Customer', email: 'demo.customer@example.com' },
    create: {
      id: SEED_IDS.customer,
      name: 'Demo Customer',
      email: 'demo.customer@example.com',
    },
  });

  await prisma.vehicle.upsert({
    where: { id: SEED_IDS.vehicle },
    update: {
      customerId: SEED_IDS.customer,
      vin: 'DEMOVIN0000000001',
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
    },
    create: {
      id: SEED_IDS.vehicle,
      customerId: SEED_IDS.customer,
      vin: 'DEMOVIN0000000001',
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
    },
  });

  console.log('Seed complete. Stable demo IDs:');
  console.log(JSON.stringify(SEED_IDS, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
