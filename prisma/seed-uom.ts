import { PrismaClient } from '@prisma/client';

export async function seedUom(prisma: PrismaClient) {
  // ── Categories ─────────────────────────────────────────────────────────────
  // Units hang off a category now, so these come first. "Quantity" is the house
  // name for the Count dimension, matching what the live data already used.
  const categorySeed = [
    { categoryCode: 'MASS', categoryName: 'Mass', dimension: 'Mass' as const },
    { categoryCode: 'VOLUME', categoryName: 'Volume', dimension: 'Volume' as const },
    { categoryCode: 'LENGTH', categoryName: 'Length', dimension: 'Length' as const },
    { categoryCode: 'QUANTITY', categoryName: 'Quantity', dimension: 'Count' as const },
    { categoryCode: 'TIME', categoryName: 'Time', dimension: 'Time' as const },
  ];
  for (const c of categorySeed) {
    await prisma.uomCategory.upsert({
      where: { categoryCode: c.categoryCode },
      update: { categoryName: c.categoryName, dimension: c.dimension },
      create: c,
    });
  }
  const categories = await prisma.uomCategory.findMany();
  const catId = (code: string) => categories.find((c) => c.categoryCode === code)!.id;

  console.log('✅ UoM categories seeded');

  // ── Units ──────────────────────────────────────────────────────────────────
  // `isBaseUom` marks the one unit per category the others convert against;
  // counted things get 0 decimal places because half a box is not a thing.
  const unitSeed: {
    name: string;
    symbol: string;
    category: string;
    base?: boolean;
    dp?: number;
  }[] = [
    // Mass
    { name: 'Kilogram', symbol: 'kg', category: 'MASS', base: true },
    { name: 'Gram', symbol: 'g', category: 'MASS' },
    { name: 'Milligram', symbol: 'mg', category: 'MASS' },
    { name: 'Pound', symbol: 'lb', category: 'MASS' },
    { name: 'Ounce', symbol: 'oz', category: 'MASS' },
    { name: 'Tonne', symbol: 't', category: 'MASS' },

    // Volume
    { name: 'Litre', symbol: 'L', category: 'VOLUME', base: true },
    { name: 'Millilitre', symbol: 'mL', category: 'VOLUME' },
    { name: 'Cubic Metre', symbol: 'm³', category: 'VOLUME' },
    { name: 'Gallon', symbol: 'gal', category: 'VOLUME' },

    // Length
    { name: 'Metre', symbol: 'm', category: 'LENGTH', base: true },
    { name: 'Centimetre', symbol: 'cm', category: 'LENGTH' },
    { name: 'Millimetre', symbol: 'mm', category: 'LENGTH' },
    { name: 'Kilometre', symbol: 'km', category: 'LENGTH' },
    { name: 'Inch', symbol: 'in', category: 'LENGTH' },
    { name: 'Foot', symbol: 'ft', category: 'LENGTH' },

    // Quantity
    { name: 'Piece', symbol: 'pcs', category: 'QUANTITY', base: true, dp: 0 },
    { name: 'Unit', symbol: 'unit', category: 'QUANTITY', dp: 0 },
    { name: 'Box', symbol: 'box', category: 'QUANTITY', dp: 0 },
    { name: 'Carton', symbol: 'ctn', category: 'QUANTITY', dp: 0 },
    { name: 'Roll', symbol: 'roll', category: 'QUANTITY', dp: 0 },

    // Time
    { name: 'Hour', symbol: 'hr', category: 'TIME' },
    { name: 'Minute', symbol: 'min', category: 'TIME' },
    { name: 'Second', symbol: 's', category: 'TIME', base: true },
  ];

  for (const u of unitSeed) {
    const data = {
      uomCode: u.symbol.toUpperCase(),
      name: u.name,
      symbol: u.symbol,
      categoryId: catId(u.category),
      isBaseUom: u.base ?? false,
      decimalPlaces: u.dp ?? 2,
    };
    await prisma.unitOfMeasure.upsert({
      where: { symbol: u.symbol },
      update: data,
      create: data,
    });
  }

  console.log('✅ Units seeded');

  // ── Fetch IDs for conversions ──────────────────────────────────────────────
  const get = (sym: string) => prisma.unitOfMeasure.findUnique({ where: { symbol: sym } });

  const [kg, g, mg, lb, oz, t,
         L, mL, m3, gal,
         m, cm, mm, km, inch, ft,
         hr, min, s] = await Promise.all([
    get('kg'), get('g'),  get('mg'), get('lb'), get('oz'), get('t'),
    get('L'),  get('mL'), get('m³'), get('gal'),
    get('m'),  get('cm'), get('mm'), get('km'), get('in'), get('ft'),
    get('hr'), get('min'), get('s'),
  ]);

  // ── Conversions ───────────────────────────────────────────────────────────
  await prisma.uomConversion.createMany({
    data: [
      // Mass
      { fromUomId: kg!.id, toUomId: g!.id,   factor: 1000 },
      { fromUomId: g!.id,  toUomId: kg!.id,  factor: 0.001 },
      { fromUomId: kg!.id, toUomId: mg!.id,  factor: 1_000_000 },
      { fromUomId: mg!.id, toUomId: g!.id,   factor: 0.001 },
      { fromUomId: kg!.id, toUomId: lb!.id,  factor: 2.20462 },
      { fromUomId: lb!.id, toUomId: kg!.id,  factor: 0.453592 },
      { fromUomId: kg!.id, toUomId: oz!.id,  factor: 35.274 },
      { fromUomId: oz!.id, toUomId: kg!.id,  factor: 0.0283495 },
      { fromUomId: t!.id,  toUomId: kg!.id,  factor: 1000 },
      { fromUomId: kg!.id, toUomId: t!.id,   factor: 0.001 },

      // Volume
      { fromUomId: L!.id,   toUomId: mL!.id, factor: 1000 },
      { fromUomId: mL!.id,  toUomId: L!.id,  factor: 0.001 },
      { fromUomId: m3!.id,  toUomId: L!.id,  factor: 1000 },
      { fromUomId: L!.id,   toUomId: m3!.id, factor: 0.001 },
      { fromUomId: gal!.id, toUomId: L!.id,  factor: 3.78541 },
      { fromUomId: L!.id,   toUomId: gal!.id, factor: 0.264172 },

      // Length
      { fromUomId: m!.id,   toUomId: cm!.id, factor: 100 },
      { fromUomId: cm!.id,  toUomId: m!.id,  factor: 0.01 },
      { fromUomId: m!.id,   toUomId: mm!.id, factor: 1000 },
      { fromUomId: mm!.id,  toUomId: m!.id,  factor: 0.001 },
      { fromUomId: km!.id,  toUomId: m!.id,  factor: 1000 },
      { fromUomId: m!.id,   toUomId: km!.id, factor: 0.001 },
      { fromUomId: inch!.id, toUomId: cm!.id, factor: 2.54 },
      { fromUomId: cm!.id,  toUomId: inch!.id, factor: 0.393701 },
      { fromUomId: ft!.id,  toUomId: m!.id,  factor: 0.3048 },
      { fromUomId: m!.id,   toUomId: ft!.id, factor: 3.28084 },

      // Time
      { fromUomId: hr!.id,  toUomId: min!.id, factor: 60 },
      { fromUomId: min!.id, toUomId: hr!.id,  factor: 0.0166667 },
      { fromUomId: min!.id, toUomId: s!.id,   factor: 60 },
      { fromUomId: s!.id,   toUomId: min!.id, factor: 0.0166667 },
      { fromUomId: hr!.id,  toUomId: s!.id,   factor: 3600 },
      { fromUomId: s!.id,   toUomId: hr!.id,  factor: 0.000277778 },
    ],
    skipDuplicates: true,
  });

  console.log('✅ Conversions seeded');
  console.log('🌱 Default UoM seeding completed!');
}

// Allow running standalone: `ts-node prisma/seed-uom.ts`
if (require.main === module) {
  const prisma = new PrismaClient();
  seedUom(prisma)
    .catch((e) => { console.error('❌ Failed:', e); process.exit(1); })
    .finally(() => prisma.$disconnect());
}
