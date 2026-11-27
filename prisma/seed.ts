import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { seedUom } from './seed-uom';
import { seedPartnerProfiles } from './seed-partner-profiles';
import { seedReasonCodes } from './seed-reason-codes';
import { seedMaterials } from './seed-materials';

const prisma = new PrismaClient();

async function main() {
  // --- Master Data ---
  await prisma.role.createMany({
    data: [
      { roleName: 'Admin' },
      { roleName: 'Planner' },
      { roleName: 'Chemist' },
      { roleName: 'QC' },
      { roleName: 'QA' },
      { roleName: 'Operator' },
    ],
    skipDuplicates: true,
  });

  const [adminRole, plannerRole, chemistRole, qcRole, qaRole, operatorRole] = await Promise.all([
    prisma.role.findUnique({ where: { roleName: 'Admin' } }),
    prisma.role.findUnique({ where: { roleName: 'Planner' } }),
    prisma.role.findUnique({ where: { roleName: 'Chemist' } }),
    prisma.role.findUnique({ where: { roleName: 'QC' } }),
    prisma.role.findUnique({ where: { roleName: 'QA' } }),
    prisma.role.findUnique({ where: { roleName: 'Operator' } }),
  ]);

  await prisma.department.createMany({
    data: [
      { departmentName: 'Administration', description: 'System administration and management' },
      { departmentName: 'Planning', description: 'Production planning and scheduling' },
      { departmentName: 'Compounding', description: 'Material compounding and mixing' },
      { departmentName: 'Quality Control', description: 'In-process and outgoing quality checks' },
      { departmentName: 'Quality Assurance', description: 'Quality systems and compliance' },
      { departmentName: 'Production', description: 'Shop-floor production operations' },
      // Asset-owning departments (referenced by machines / maintenance).
      { departmentName: 'Molding', description: 'Injection & compression molding lines' },
      { departmentName: 'Stamping', description: 'Stamping and die-cutting operations' },
      { departmentName: 'Maintenance', description: 'Equipment maintenance and engineering' },
    ],
    skipDuplicates: true,
  });

  const [adminDept, planningDept, compoundingDept, qcDept, qaDept, productionDept, moldingDept, stampingDept] = await Promise.all([
    prisma.department.findUnique({ where: { departmentName: 'Administration' } }),
    prisma.department.findUnique({ where: { departmentName: 'Planning' } }),
    prisma.department.findUnique({ where: { departmentName: 'Compounding' } }),
    prisma.department.findUnique({ where: { departmentName: 'Quality Control' } }),
    prisma.department.findUnique({ where: { departmentName: 'Quality Assurance' } }),
    prisma.department.findUnique({ where: { departmentName: 'Production' } }),
    prisma.department.findUnique({ where: { departmentName: 'Molding' } }),
    prisma.department.findUnique({ where: { departmentName: 'Stamping' } }),
  ]);

  // Passwords are bcrypt-hashed before storing. Upsert (not createMany) so a
  // re-seed refreshes the password hash on existing users without breaking the
  // foreign-key relations that point at them.
  const A1 = '/images/avatar/avatar1.png';
  const A2 = '/images/avatar/avatar2.png';
  const seedUsers = [
    { username: 'admin', email: 'admin@mes.local', fullName: 'Nurul Aisyah', password: 'admin123', roleId: adminRole!.id, departmentId: adminDept!.id, avatar: A1, avatarBg: '#6366f1' },
    { username: 'planner1', email: 'planner1@mes.local', fullName: 'Ahmad Firdaus', password: 'planner123', roleId: plannerRole!.id, departmentId: planningDept!.id, avatar: A2, avatarBg: '#0ea5e9' },
    { username: 'chemist1', email: 'chemist1@mes.local', fullName: 'Siti Nabilah', password: 'chemist123', roleId: chemistRole!.id, departmentId: compoundingDept!.id, avatar: A1, avatarBg: '#10b981' },
    { username: 'qc1', email: 'qc1@mes.local', fullName: 'Muhammad Haziq', password: 'qc123', roleId: qcRole!.id, departmentId: qcDept!.id, avatar: A2, avatarBg: '#f59e0b' },
    { username: 'qa1', email: 'qa1@mes.local', fullName: 'Farah Adriana', password: 'qa123', roleId: qaRole!.id, departmentId: qaDept!.id, avatar: A1, avatarBg: '#f43f5e' },
    { username: 'operator1', email: 'operator1@mes.local', fullName: 'Tan Wei Jie', password: 'operator123', roleId: operatorRole!.id, departmentId: productionDept!.id, avatar: A2, avatarBg: '#8b5cf6' },
    { username: 'operator2', email: 'operator2@mes.local', fullName: 'Raj Kumaran', password: 'operator123', roleId: operatorRole!.id, departmentId: productionDept!.id, avatar: A1, avatarBg: '#14b8a6' },
  ];

  for (const u of seedUsers) {
    const passwordHash = await bcrypt.hash(u.password, 10);
    await prisma.user.upsert({
      where: { username: u.username },
      update: { email: u.email, passwordHash, fullName: u.fullName, roleId: u.roleId, departmentId: u.departmentId, isActive: true, avatar: u.avatar, avatarBg: u.avatarBg },
      create: { username: u.username, email: u.email, fullName: u.fullName, passwordHash, roleId: u.roleId, departmentId: u.departmentId, isActive: true, avatar: u.avatar, avatarBg: u.avatarBg },
    });
  }

  // --- A1 Organization structure ---
  // Unit types are the base; units reference them and hang off each other. The
  // A1 overhaul replaced the old Company/Plant/Area/Line/WorkCenter tables and
  // this seed was never updated to match, so a fresh database came up with no
  // organization at all — which assets and floor plans both depend on.
  await prisma.unitType.createMany({
    data: [
      { typeCode: 'COMPANY', typeName: 'Company', category: 'Legal', operationalUnit: false },
      { typeCode: 'PLANT', typeName: 'Plant', category: 'Site', operationalUnit: false },
      { typeCode: 'AREA', typeName: 'Area', category: 'Production', operationalUnit: false },
      { typeCode: 'LINE', typeName: 'Line', category: 'Production', operationalUnit: false },
      { typeCode: 'WC', typeName: 'Work Center', category: 'Process', operationalUnit: true },
    ],
    skipDuplicates: true,
  });

  const unitTypeIds = Object.fromEntries(
    (await prisma.unitType.findMany({ select: { id: true, typeCode: true } })).map((t) => [
      t.typeCode,
      t.id,
    ]),
  );

  // Created in order so each level's parent already exists.
  const orgSeed: Array<{
    code: string;
    name: string;
    type: string;
    parent?: string;
    picUsername?: string;
  }> = [
    { code: 'CMP-01', name: 'Sinar Presisi Sdn Bhd', type: 'COMPANY' },
    { code: 'PLT-A', name: 'Plant A - Shah Alam', type: 'PLANT', parent: 'CMP-01', picUsername: 'planner1' },
    { code: 'AR-ASM', name: 'Assembly Area', type: 'AREA', parent: 'PLT-A', picUsername: 'operator1' },
    { code: 'LINE-01', name: 'Line 01', type: 'LINE', parent: 'AR-ASM' },
    { code: 'WC-CUT', name: 'Cutting Station', type: 'WC', parent: 'LINE-01' },
  ];

  const unitIds: Record<string, number> = {};
  for (const u of orgSeed) {
    const existing = await prisma.organizationUnit.findUnique({ where: { unitCode: u.code } });
    if (existing) {
      unitIds[u.code] = existing.id;
      continue;
    }
    const created = await prisma.organizationUnit.create({
      data: {
        unitCode: u.code,
        unitName: u.name,
        typeId: unitTypeIds[u.type],
        parentId: u.parent ? unitIds[u.parent] : null,
        status: 'Active',
      },
    });
    unitIds[u.code] = created.id;
  }

  // Detail rows. The first of each is what the directory and tree display.
  const picFor = async (username: string) =>
    prisma.user.findUnique({ where: { username }, select: { id: true, fullName: true } });

  const [plantPic, areaPic] = await Promise.all([picFor('planner1'), picFor('operator1')]);

  if (!(await prisma.unitAddress.count())) {
    await prisma.unitAddress.createMany({
      data: [
        { unitId: unitIds['CMP-01'], addressType: 'Registered', line1: 'Lot 12, Kawasan Perindustrian Shah Alam', city: 'Shah Alam', state: 'Selangor', postcode: '40200', country: 'Malaysia', sortOrder: 0 },
        { unitId: unitIds['PLT-A'], addressType: 'Site', line1: 'Plant A', city: 'Shah Alam', state: 'Selangor', postcode: '40200', country: 'Malaysia', sortOrder: 0 },
      ],
    });
  }

  if (!(await prisma.unitResponsibility.count())) {
    await prisma.unitResponsibility.createMany({
      data: [
        { unitId: unitIds['PLT-A'], responsibilityType: 'Head of Unit', userId: plantPic!.id, employeeName: plantPic!.fullName, sortOrder: 0 },
        { unitId: unitIds['AR-ASM'], responsibilityType: 'Person in Charge', userId: areaPic!.id, employeeName: areaPic!.fullName, sortOrder: 0 },
      ],
    });
  }

  if (!(await prisma.unitAttribute.count())) {
    await prisma.unitAttribute.createMany({
      data: [
        { unitId: unitIds['CMP-01'], attributeName: 'Registration No', dataType: 'Text', value: '202101012345', sortOrder: 0 },
        { unitId: unitIds['CMP-01'], attributeName: 'Contact', dataType: 'Text', value: '+60 3-5511 8800', sortOrder: 1 },
      ],
    });
  }

  // Partner categories first, then the partners that reference them.
  await prisma.partnerCategory.createMany({
    data: [
      { categoryCode: "RAW",  categoryName: "Raw Material Supplier", appliesTo: "Supplier" },
      { categoryCode: "SERV", categoryName: "Service Provider",      appliesTo: "Supplier" },
      { categoryCode: "OEM",  categoryName: "OEM Customer",           appliesTo: "Customer" },
      { categoryCode: "DIST", categoryName: "Distributor",            appliesTo: "Customer" },
      { categoryCode: "GEN",  categoryName: "General",                appliesTo: null },
    ],
    skipDuplicates: true,
  });

  const [rawCat, oemCat] = await Promise.all([
    prisma.partnerCategory.findUnique({ where: { categoryCode: "RAW" } }),
    prisma.partnerCategory.findUnique({ where: { categoryCode: "OEM" } }),
  ]);

  await prisma.businessPartner.createMany({
    data: [
      { partnerCode: "SUP001", partnerName: "Global Chemicals",  categoryId: rawCat!.id, leadTimeDays: 14, preferred: true,  country: "Malaysia", primaryContact: "Rahim Aziz",   phone: '+60 3-1234 5678', email: 'sales@globalchem.com',   address: 'Lot 12, Shah Alam Industrial Park, Selangor' },
      { partnerCode: 'SUP002', partnerName: 'Metals Inc.', categoryId: rawCat!.id, leadTimeDays: 21, preferred: false, country: 'Malaysia', primaryContact: 'Grace Tan', phone: '+60 3-8765 4321', email: 'orders@metalsinc.com',   address: '88 Steel Road, Klang, Selangor' },
      { partnerCode: "SUP003", partnerName: "Polymer Solutions", categoryId: rawCat!.id, leadTimeDays: 10, preferred: true,  country: "Malaysia", primaryContact: "David Lim",    phone: '+60 4-2233 4455', email: 'info@polymersol.com',    address: '5 Polymer Lane, Prai, Penang' },
    ],
    skipDuplicates: true,
  });

  const [supplier1, supplier2, supplier3] = await Promise.all([
    prisma.businessPartner.findFirst({ where: { partnerName: 'Global Chemicals' } }),
    prisma.businessPartner.findFirst({ where: { partnerName: 'Metals Inc.' } }),
    prisma.businessPartner.findFirst({ where: { partnerName: 'Polymer Solutions' } }),
  ]);

  // --- Customers (master data) ---
  await prisma.businessPartner.createMany({
    data: [
      { partnerCode: 'CUST001', partnerName: 'Auto Parts Berhad', categoryId: oemCat!.id, country: 'Malaysia', deliveryRequirement: 'Weekly delivery, pallets shrink-wrapped.', primaryContact: 'Nurul Huda', phone: '+60 3-5544 3322', email: 'purchasing@autoparts.my', address: 'Persiaran Kuala Selangor, Shah Alam' },
      { partnerCode: 'CUST002', partnerName: 'Consumer Goods Sdn', categoryId: oemCat!.id, country: 'Malaysia', deliveryRequirement: 'Fortnightly delivery to Puchong DC.', primaryContact: 'Kevin Wong', phone: '+60 3-6677 8899', email: 'procure@cgoods.com', address: 'Jalan Industri 3, Puchong, Selangor' },
      { partnerCode: 'CUST003', partnerName: 'Medical Devices Co.', categoryId: oemCat!.id, country: 'Malaysia', deliveryRequirement: 'Cleanroom packaging; COA with every lot.', primaryContact: 'Aisyah Karim', phone: '+60 7-3344 5566', email: 'supply@meddevices.com', address: 'Tampoi Industrial Area, Johor Bahru' },
    ],
    skipDuplicates: true,
  });

  // What each partner *is* lives here, not on the partner row. Polymer Solutions
  // gets two roles to exercise the multi-role case the old single class could
  // not express — it both supplies resin and takes on subcontract moulding.
  const seedPartners = await prisma.businessPartner.findMany({
    where: { partnerCode: { in: ['SUP001', 'SUP002', 'SUP003', 'CUST001', 'CUST002', 'CUST003'] } },
    select: { id: true, partnerCode: true },
  });
  const partnerIdOf = (code: string) =>
    seedPartners.find((p) => p.partnerCode === code)!.id;

  await prisma.partnerClass.createMany({
    data: [
      { partnerId: partnerIdOf('SUP001'), classType: 'Supplier', internalCode: 'V-1001', categoryId: rawCat!.id },
      { partnerId: partnerIdOf('SUP002'), classType: 'Supplier', internalCode: 'V-1002', categoryId: rawCat!.id },
      { partnerId: partnerIdOf('SUP003'), classType: 'Supplier', internalCode: 'V-1003', categoryId: rawCat!.id },
      { partnerId: partnerIdOf('SUP003'), classType: 'Subcontractor', internalCode: 'SC-2001', categoryId: rawCat!.id },
      { partnerId: partnerIdOf('CUST001'), classType: 'Customer', internalCode: 'C-5001', categoryId: oemCat!.id },
      { partnerId: partnerIdOf('CUST002'), classType: 'Customer', internalCode: 'C-5002', categoryId: oemCat!.id },
      { partnerId: partnerIdOf('CUST003'), classType: 'Customer', internalCode: 'C-5003', categoryId: oemCat!.id },
    ],
    skipDuplicates: true,
  });

  // Profiles, quality requirements and the contact / address / delivery tables.
  // Runs after the classes exist because the supplier and customer fields only
  // make sense for the classes a partner actually holds.
  await seedPartnerProfiles(prisma);

  // Reason codes: independent of the partner data above, but seeded here so the
  // module has something to show.
  await seedReasonCodes(prisma);

  // Material classification lookups, then the materials that reference them.
  await prisma.materialType.createMany({
    data: [
      { typeCode: "RAW_MATERIAL", typeName: "Raw Material" },
      { typeCode: "CONSUMABLE", typeName: "Consumable" },
    ],
    skipDuplicates: true,
  });
  await prisma.materialCategory.createMany({
    data: [
      { categoryCode: "DIRECT", categoryName: "Direct Material" },
      { categoryCode: "INDIRECT", categoryName: "Indirect Material" },
    ],
    skipDuplicates: true,
  });
  await prisma.materialGroup.createMany({
    data: [{ groupCode: "GEN", groupName: "General" }],
    skipDuplicates: true,
  });

  const [rawType, consumableType] = await Promise.all([
    prisma.materialType.findUnique({ where: { typeCode: "RAW_MATERIAL" } }),
    prisma.materialType.findUnique({ where: { typeCode: "CONSUMABLE" } }),
  ]);

  await prisma.material.createMany({
    data: [
      { materialCode: 'MAT001', materialName: 'Steel Bar', typeId: rawType!.id, quantity: 200, unitOfMeasure: 'kg', reorderLevel: 50, storageLocation: 'Warehouse B', batchNo: 'B-STL-001', supplierName: 'Metals Inc.', supplierId: supplier2!.id },
      { materialCode: 'MAT002', materialName: 'Aluminium Sheet', typeId: rawType!.id, quantity: 120, unitOfMeasure: 'sheet', reorderLevel: 30, storageLocation: 'Warehouse B', batchNo: 'B-ALU-002', supplierName: 'Metals Inc.', supplierId: supplier2!.id },
      { materialCode: 'MAT003', materialName: 'Plastic Resin ABS', typeId: rawType!.id, quantity: 500, unitOfMeasure: 'kg', reorderLevel: 100, storageLocation: 'Warehouse A', batchNo: 'B-ABS-003', supplierName: 'Global Chemicals', supplierId: supplier1!.id },
      { materialCode: 'MAT004', materialName: 'Plastic Resin PP', typeId: rawType!.id, quantity: 450, unitOfMeasure: 'kg', reorderLevel: 100, storageLocation: 'Warehouse A', batchNo: 'B-PP-004', supplierName: 'Polymer Solutions', supplierId: supplier3!.id },
      { materialCode: 'MAT005', materialName: 'Carbon Black', typeId: consumableType!.id, quantity: 80, unitOfMeasure: 'kg', reorderLevel: 100, storageLocation: 'Warehouse C', batchNo: 'B-CB-005', supplierName: 'Global Chemicals', supplierId: supplier1!.id },
    ],
    skipDuplicates: true,
  });

  // Material specifications. These were a free-text `specs` JSON column until
  // the material wizard replaced it with a table that can hold a min/target/max
  // QC can check against. Seeded as values, which is what they are.
  const materialSpecSeed: Record<string, Record<string, string>> = {
    'MAT001': { 'grade': 'A36', 'length': '6m', 'temperature': 'ambient' },
    'MAT002': { 'thickness': '2mm', 'size': '1x2m', 'grade': '6061' },
    'MAT003': { 'type': 'ABS', 'color': 'White', 'mfi': '20' },
    'MAT004': { 'type': 'PP', 'color': 'Natural', 'mfi': '12' },
    'MAT005': { 'type': 'N330', 'particle_size': '28nm' },
  };

  for (const [code, specs] of Object.entries(materialSpecSeed)) {
    const mat = await prisma.material.findUnique({ where: { materialCode: code } });
    if (!mat) continue;
    await prisma.materialSpecification.deleteMany({ where: { materialId: mat.id } });
    await prisma.materialSpecification.createMany({
      data: Object.entries(specs).map(([specification, value], i) => ({
        materialId: mat.id,
        specification,
        value,
        sortOrder: i,
      })),
    });
  }

  // The single supplier becomes row 1 of the material supplier list, which is
  // now the source of truth; `supplierId` mirrors it.
  for (const mat of await prisma.material.findMany({ where: { supplierId: { not: null } } })) {
    await prisma.materialSupplier.deleteMany({ where: { materialId: mat.id } });
    await prisma.materialSupplier.create({
      data: { materialId: mat.id, supplierId: mat.supplierId!, status: 'Active', sortOrder: 0 },
    });
  }

  console.log('✅ Material specifications and suppliers seeded');

  // Align the materials to the six-step wizard: classification, revision,
  // quality and traceability, ranged specs, supplier terms, packaging and
  // substitutes. Runs last because it references partners and units.
  await seedMaterials(prisma);


  const [mat1, mat2, mat3, mat4, mat5] = await Promise.all([
    prisma.material.findUnique({ where: { materialCode: 'MAT001' } }),
    prisma.material.findUnique({ where: { materialCode: 'MAT002' } }),
    prisma.material.findUnique({ where: { materialCode: 'MAT003' } }),
    prisma.material.findUnique({ where: { materialCode: 'MAT004' } }),
    prisma.material.findUnique({ where: { materialCode: 'MAT005' } }),
  ]);

  await prisma.product.createMany({
    data: [
      { productCode: 'PROD001', productName: 'Dashboard Air Vent Louvre' },
      { productCode: 'PROD002', productName: 'Battery Terminal Cover' },
      { productCode: 'PROD003', productName: '6-Pin Connector Housing' },
    ],
    skipDuplicates: true,
  });

  const [prod1, prod2, prod3] = await Promise.all([
    prisma.product.findUnique({ where: { productCode: 'PROD001' } }),
    prisma.product.findUnique({ where: { productCode: 'PROD002' } }),
    prisma.product.findUnique({ where: { productCode: 'PROD003' } }),
  ]);

  // Asset registry: machines first, then the moulds and tools mounted on them.
  await prisma.equipment.createMany({
    data: [
      { equipmentCode: 'MC001', equipmentName: 'Haitian MA1600 III', assetType: 'Machine', process: 'Injection Moulding', manufacturer: 'Haitian', model: 'MA1600 III', serialNumber: 'HT-1600-0091', oeeTracked: true, downtimeTracked: true, departmentId: moldingDept!.id,  location: 'Plant 1 - Moulding Bay A', purchaseDate: new Date('2020-03-15'), status: 'Available',   remarks: 'Primary 160T injection machine for dashboard trim parts.' },
      { equipmentCode: 'MC002', equipmentName: 'Chin Fong OCP-160',  assetType: 'Machine', process: 'Stamping',           manufacturer: 'Chin Fong', model: 'OCP-160', serialNumber: 'CF-160-2214',  oeeTracked: true, downtimeTracked: true, departmentId: stampingDept!.id, location: 'Plant 1 - Stamping Bay B', purchaseDate: new Date('2019-07-22'), status: 'Available',   remarks: '160T press for blanking and forming operations.' },
      { equipmentCode: 'MC003', equipmentName: 'Nissei NEX140-IV',   assetType: 'Machine', process: 'Injection Moulding', manufacturer: 'Nissei', model: 'NEX140-IV', serialNumber: 'NS-140-0477',  oeeTracked: true, downtimeTracked: true, departmentId: moldingDept!.id,  location: 'Plant 1 - Moulding Bay A', purchaseDate: new Date('2021-11-05'), status: 'Maintenance', remarks: 'Scheduled preventive maintenance — target back online in 2 days.' },
    ],
    skipDuplicates: true,
  });

  const [machine1, machine2, machine3] = await Promise.all([
    prisma.equipment.findUnique({ where: { equipmentCode: 'MC001' } }),
    prisma.equipment.findUnique({ where: { equipmentCode: 'MC002' } }),
    prisma.equipment.findUnique({ where: { equipmentCode: 'MC003' } }),
  ]);

  // Sub-assets hang off their machine via parentId. They are excluded from OEE
  // and downtime — those are measured on the machine that carries them.
  await prisma.equipment.createMany({
    data: [
      { equipmentCode: 'TOOL001', equipmentName: 'Injection Tool A', assetType: 'Tool', process: 'Injection', parentId: machine1!.id, status: 'Available',   remarks: 'Primary injection tool for Widget A. Inspect at 80k cycles.' },
      { equipmentCode: 'TOOL002', equipmentName: 'Press Tool B',     assetType: 'Tool', process: 'Press',     parentId: machine2!.id, status: 'Maintenance', remarks: 'Nearing end of life. Schedule replacement soon.' },
      { equipmentCode: 'TOOL003', equipmentName: 'Injection Tool C', assetType: 'Tool', process: 'Injection', parentId: machine3!.id, status: 'Available',   remarks: 'New tool, no maintenance required yet.' },
      { equipmentCode: 'MOULD001', equipmentName: 'Widget A Mould',    assetType: 'Mould', process: 'Injection', parentId: machine1!.id, status: 'Available' },
      { equipmentCode: 'MOULD002', equipmentName: 'Gadget B Die',      assetType: 'Mould', process: 'Stamping',  parentId: machine2!.id, status: 'Available' },
      { equipmentCode: 'MOULD003', equipmentName: 'Component C Mould', assetType: 'Mould', process: 'Injection', parentId: machine3!.id, status: 'Available' },
    ],
    skipDuplicates: true,
  });

  const [tool1, tool2] = await Promise.all([
    prisma.equipment.findUnique({ where: { equipmentCode: 'TOOL001' } }),
    prisma.equipment.findUnique({ where: { equipmentCode: 'TOOL002' } }),
  ]);

  const [mould1, mould2] = await Promise.all([
    prisma.equipment.findUnique({ where: { equipmentCode: 'MOULD001' } }),
    prisma.equipment.findUnique({ where: { equipmentCode: 'MOULD002' } }),
  ]);

  // --- Transactional Data ---
  await prisma.bom.createMany({
    data: [
      { productId: prod1!.id, revision: 'A', isDefault: true },
      { productId: prod2!.id, revision: 'A', isDefault: true },
      { productId: prod3!.id, revision: 'A', isDefault: true },
      { productId: prod1!.id, revision: 'B', isDefault: false },
    ],
    skipDuplicates: true,
  });

  const [bom1, bom2, bom3, bom1B] = await Promise.all([
    prisma.bom.findFirst({ where: { productId: prod1!.id, revision: 'A' } }),
    prisma.bom.findFirst({ where: { productId: prod2!.id, revision: 'A' } }),
    prisma.bom.findFirst({ where: { productId: prod3!.id, revision: 'A' } }),
    prisma.bom.findFirst({ where: { productId: prod1!.id, revision: 'B' } }),
  ]);

  await prisma.bomItem.createMany({
    data: [
      { bomId: bom1!.id, materialId: mat1!.id, quantity: 10.5, unitOfMeasure: 'kg' },
      { bomId: bom1!.id, materialId: mat3!.id, quantity: 5.2, unitOfMeasure: 'kg' },
      { bomId: bom1!.id, materialId: mat5!.id, quantity: 0.1, unitOfMeasure: 'kg' },
      { bomId: bom2!.id, materialId: mat2!.id, quantity: 8.0, unitOfMeasure: 'pcs' },
      { bomId: bom2!.id, materialId: mat4!.id, quantity: 2.5, unitOfMeasure: 'kg' },
      { bomId: bom3!.id, materialId: mat3!.id, quantity: 15.0, unitOfMeasure: 'kg' },
      { bomId: bom3!.id, materialId: mat5!.id, quantity: 0.5, unitOfMeasure: 'kg' },
      { bomId: bom1B!.id, materialId: mat1!.id, quantity: 12.0, unitOfMeasure: 'kg' },
      { bomId: bom1B!.id, materialId: mat3!.id, quantity: 4.8, unitOfMeasure: 'kg' },
      { bomId: bom1B!.id, materialId: mat5!.id, quantity: 0.2, unitOfMeasure: 'kg' },
    ],
    skipDuplicates: true,
  });

  await prisma.materialBatch.createMany({
    data: [
      { materialId: mat1!.id, batchNo: 'BATCH001', qtyReceived: 100.0, qtyAvailable: 80.5, receivedDate: new Date('2025-09-01'), expiryDate: new Date('2026-09-01') },
      { materialId: mat2!.id, batchNo: 'BATCH002', qtyReceived: 50.0, qtyAvailable: 50.0, receivedDate: new Date('2025-09-10'), expiryDate: new Date('2026-09-10') },
      { materialId: mat3!.id, batchNo: 'BATCH003', qtyReceived: 200.0, qtyAvailable: 180.0, receivedDate: new Date('2025-09-05'), expiryDate: new Date('2026-09-05') },
      { materialId: mat4!.id, batchNo: 'BATCH004', qtyReceived: 150.0, qtyAvailable: 150.0, receivedDate: new Date('2025-09-12'), expiryDate: new Date('2026-09-12') },
      { materialId: mat5!.id, batchNo: 'BATCH005', qtyReceived: 25.0, qtyAvailable: 24.5, receivedDate: new Date('2025-09-08'), expiryDate: new Date('2026-09-08') },
    ],
    skipDuplicates: true,
  });

  const [batch1, batch2, batch3, batch4, batch5] = await Promise.all([
    prisma.materialBatch.findUnique({ where: { batchNo: 'BATCH001' } }),
    prisma.materialBatch.findUnique({ where: { batchNo: 'BATCH002' } }),
    prisma.materialBatch.findUnique({ where: { batchNo: 'BATCH003' } }),
    prisma.materialBatch.findUnique({ where: { batchNo: 'BATCH004' } }),
    prisma.materialBatch.findUnique({ where: { batchNo: 'BATCH005' } }),
  ]);

  const planner = await prisma.user.findUnique({ where: { username: 'planner1' } });
  await prisma.workOrder.createMany({
    data: [
      { workOrderNo: 'WO001', productId: prod1!.id, bomId: bom1!.id, qtyPlanned: 100, startDate: new Date('2025-09-20'), endDate: new Date('2025-09-25'), plannerId: planner!.id, status: 'Planned' },
      { workOrderNo: 'WO002', productId: prod2!.id, bomId: bom2!.id, qtyPlanned: 50, startDate: new Date('2025-09-22'), endDate: new Date('2025-09-26'), plannerId: planner!.id, status: 'InProgress' },
      { workOrderNo: 'WO003', productId: prod3!.id, bomId: bom3!.id, qtyPlanned: 200, startDate: new Date('2025-09-25'), endDate: new Date('2025-09-30'), plannerId: planner!.id, status: 'Planned' },
    ],
    skipDuplicates: true,
  });

  const [wo1, wo2] = await Promise.all([
    prisma.workOrder.findUnique({ where: { workOrderNo: 'WO001' } }),
    prisma.workOrder.findUnique({ where: { workOrderNo: 'WO002' } }),
  ]);

  const chemist = await prisma.user.findUnique({ where: { username: 'chemist1' } });
  const qcUser = await prisma.user.findUnique({ where: { username: 'qc1' } });
  const qaUser = await prisma.user.findUnique({ where: { username: 'qa1' } });

  await prisma.compoundingOrder.create({
    data: {
      workOrderId: wo1!.id,
      chemistId: chemist!.id,
      qcId: qcUser!.id,
      qaId: qaUser!.id,
      status: 'QAApproved',
    },
  });

  await prisma.compoundingOrder.create({
    data: {
      workOrderId: wo2!.id,
      chemistId: chemist!.id,
      qcId: qcUser!.id,
      status: 'QCVerified',
    },
  });

  const [compOrder1, compOrder2] = await Promise.all([
    prisma.compoundingOrder.findFirst({ where: { workOrderId: wo1!.id } }),
    prisma.compoundingOrder.findFirst({ where: { workOrderId: wo2!.id } }),
  ]);

  await prisma.compoundingMaterialLine.createMany({
    data: [
      { compoundingId: compOrder1!.id, materialId: mat1!.id, requiredQty: 10.5, actualQty: 10.6, materialBatchId: batch1!.id },
      { compoundingId: compOrder1!.id, materialId: mat3!.id, requiredQty: 5.2, actualQty: 5.2, materialBatchId: batch3!.id },
      { compoundingId: compOrder1!.id, materialId: mat5!.id, requiredQty: 0.1, actualQty: 0.1, materialBatchId: batch5!.id },
      { compoundingId: compOrder2!.id, materialId: mat2!.id, requiredQty: 8.0, actualQty: 8.0, materialBatchId: batch2!.id },
      { compoundingId: compOrder2!.id, materialId: mat4!.id, requiredQty: 2.5, actualQty: 2.5, materialBatchId: batch4!.id },
    ],
    skipDuplicates: true,
  });

  await prisma.productionBatch.create({
    data: {
      workOrderId: wo1!.id,
      machineId: machine1!.id,
      toolId: tool1!.id,
      mouldId: mould1!.id,
      batchNo: 'PRODBATCH001',
      startTime: new Date('2025-09-21T08:00:00'),
      endTime: new Date('2025-09-21T16:00:00'),
      qtyGood: 95,
      qtyReject: 5,
      status: 'Completed',
    },
  });

  await prisma.productionBatch.create({
    data: {
      workOrderId: wo2!.id,
      machineId: machine2!.id,
      toolId: tool2!.id,
      mouldId: mould2!.id,
      batchNo: 'PRODBATCH002',
      startTime: new Date('2025-09-22T08:00:00'),
      endTime: null,
      qtyGood: 30,
      qtyReject: 2,
      status: 'InProgress',
    },
  });

  const [prodBatch1, prodBatch2] = await Promise.all([
    prisma.productionBatch.findUnique({ where: { batchNo: 'PRODBATCH001' } }),
    prisma.productionBatch.findUnique({ where: { batchNo: 'PRODBATCH002' } }),
  ]);

  const operator1 = await prisma.user.findUnique({ where: { username: 'operator1' } });
  const operator2 = await prisma.user.findUnique({ where: { username: 'operator2' } });

  await prisma.productionRecord.createMany({
    data: [
      {
        productionBatchId: prodBatch1!.id,
        operatorId: operator1!.id,
        taskStart: new Date('2025-09-21T08:00:00'),
        taskEnd: new Date('2025-09-21T16:00:00'),
        qtyProcessed: 100,
      },
      {
        productionBatchId: prodBatch2!.id,
        operatorId: operator2!.id,
        taskStart: new Date('2025-09-22T08:00:00'),
        taskEnd: null,
        qtyProcessed: 32,
      },
    ],
    skipDuplicates: true,
  });

  await prisma.productionMaterialConsumption.createMany({
    data: [
      {
        productionBatchId: prodBatch1!.id,
        materialBatchId: batch1!.id,
        qtyConsumed: 10.6,
        consumedAt: new Date('2025-09-21T16:00:00'),
      },
      {
        productionBatchId: prodBatch1!.id,
        materialBatchId: batch3!.id,
        qtyConsumed: 5.2,
        consumedAt: new Date('2025-09-21T16:00:00'),
      },
      {
        productionBatchId: prodBatch2!.id,
        materialBatchId: batch2!.id,
        qtyConsumed: 8.0,
        consumedAt: new Date('2025-09-22T12:00:00'),
      },
    ],
    skipDuplicates: true,
  });

  await prisma.downtimeEvent.createMany({
    data: [
      {
        machineId: machine1!.id,
        productionBatchId: prodBatch1!.id,
        startTime: new Date('2025-09-21T10:00:00'),
        endTime: new Date('2025-09-21T10:30:00'),
        category: 'Planned',
        cause: 'Routine maintenance',
        reportedBy: operator1!.id,
      },
      {
        machineId: machine2!.id,
        productionBatchId: prodBatch2!.id,
        startTime: new Date('2025-09-22T14:00:00'),
        endTime: null,
        category: 'Unplanned',
        cause: 'Material jam',
        reportedBy: operator2!.id,
      },
    ],
    skipDuplicates: true,
  });

  const qc = await prisma.user.findUnique({ where: { username: 'qc1' } });
  await prisma.qcRecord.createMany({
    data: [
      {
        productionBatchId: prodBatch1!.id,
        inspectorId: qc!.id,
        qcType: 'IPQC',
        checkedAt: new Date('2025-09-21T12:00:00'),
        result: 'Pass',
        remarks: 'In-process check - all parameters within spec',
      },
      {
        productionBatchId: prodBatch1!.id,
        inspectorId: qc!.id,
        qcType: 'OQC',
        checkedAt: new Date('2025-09-21T17:00:00'),
        result: 'Pass',
        remarks: 'Final inspection completed successfully',
      },
      {
        productionBatchId: prodBatch2!.id,
        inspectorId: qc!.id,
        qcType: 'IPQC',
        checkedAt: new Date('2025-09-22T11:00:00'),
        result: 'Fail',
        remarks: 'Dimension out of tolerance',
      },
    ],
    skipDuplicates: true,
  });

  const [qcRec1, qcRec2, qcRec3] = await Promise.all([
    prisma.qcRecord.findFirst({ where: { productionBatchId: prodBatch1!.id, qcType: 'IPQC' } }),
    prisma.qcRecord.findFirst({ where: { productionBatchId: prodBatch1!.id, qcType: 'OQC' } }),
    prisma.qcRecord.findFirst({ where: { productionBatchId: prodBatch2!.id } }),
  ]);

  await prisma.qcTestParameter.createMany({
    data: [
      { qcId: qcRec1!.id, parameterName: 'Length', expectedValue: '100mm ± 0.5mm', actualValue: '100.2mm', status: 'Pass' },
      { qcId: qcRec1!.id, parameterName: 'Weight', expectedValue: '50g ± 2g', actualValue: '51g', status: 'Pass' },
      { qcId: qcRec2!.id, parameterName: 'Surface Finish', expectedValue: 'Smooth', actualValue: 'Smooth', status: 'Pass' },
      { qcId: qcRec3!.id, parameterName: 'Width', expectedValue: '50mm ± 0.3mm', actualValue: '50.8mm', status: 'Fail' },
    ],
    skipDuplicates: true,
  });

  await prisma.rejectScrap.createMany({
    data: [
      { productionBatchId: prodBatch1!.id, qcId: qcRec1!.id, reason: 'Short shot', quantity: 3, disposition: 'Rework' },
      { productionBatchId: prodBatch1!.id, qcId: qcRec2!.id, reason: 'Flash', quantity: 2, disposition: 'Scrap' },
      { productionBatchId: prodBatch2!.id, qcId: qcRec3!.id, reason: 'Dimension out of tolerance', quantity: 2, disposition: 'Rework' },
    ],
    skipDuplicates: true,
  });

  const qa = await prisma.user.findUnique({ where: { username: 'qa1' } });
  await prisma.packingRecord.createMany({
    data: [
      { productionBatchId: prodBatch1!.id, packedById: qa!.id, packageType: 'Cardboard Box', qtyPacked: 90, packedAt: new Date('2025-09-21T18:00:00') },
      { productionBatchId: prodBatch1!.id, packedById: qa!.id, packageType: 'Cardboard Box', qtyPacked: 5, packedAt: new Date('2025-09-21T18:30:00') },
    ],
    skipDuplicates: true,
  });

  // --- Maintenance ---
  await prisma.maintenance.createMany({
    data: [
      {
        machineId: machine1!.id,
        scheduledDate: new Date('2025-06-20'),
        maintenanceType: 'Preventive',
        assignedTo: chemist!.id,
        status: 'Scheduled',
        description: 'Monthly check-up',
        remarks: 'Monthly check-up',
      },
      {
        machineId: machine2!.id,
        scheduledDate: new Date('2025-06-21'),
        maintenanceType: 'Corrective',
        assignedTo: qcUser!.id,
        status: 'In Progress',
        description: 'Motor temperature abnormal',
        remarks: 'Motor temperature abnormal',
      },
      {
        machineId: machine3!.id,
        scheduledDate: new Date('2025-06-17'),
        maintenanceType: 'Preventive',
        assignedTo: operator1!.id,
        status: 'Completed',
        description: 'Routine preventive check',
        remarks: 'All parts functioning well',
      },
    ],
  });

  // --- Notifications (inbox) ---
  const admin = await prisma.user.findUnique({ where: { username: 'admin' } });
  await prisma.notification.createMany({
    data: [
      { userId: chemist!.id,   type: 'maintenance', title: 'Maintenance assigned: Injection Molder #1', body: 'Preventive maintenance scheduled for 20/06/2025.', link: '/maintenancemgt/maintenanceList', isRead: false },
      { userId: qcUser!.id,    type: 'maintenance', title: 'Maintenance assigned: Press Machine #1',    body: 'Corrective maintenance is in progress.',        link: '/maintenancemgt/maintenanceList', isRead: false },
      { userId: operator1!.id, type: 'downtime',    title: 'Downtime still open: Injection Molder #1',   body: 'A downtime you reported has not been resolved.', link: '/maintenancemgt/downtimeList',    isRead: false },
      { userId: admin!.id,     type: 'stock',       title: 'Low stock: Carbon Black',                    body: 'Material has dropped below its reorder level.',  link: '/materialmgt/materiallist',       isRead: false },
      { userId: admin!.id,     type: 'workorder',   title: 'Work order WO-2024-0510 issued',             body: 'Assigned to Line A.',                            link: '/workorder',                      isRead: true },
    ],
  });

  // --- Process templates (pre-fill work-order process steps) ---
  const processTemplates = [
    { name: 'Injection Molding', steps: ['Material Loading', 'Heating', 'Injection', 'Cooling', 'Ejection', 'Trimming'] },
    { name: 'Stamping', steps: ['Coil Feeding', 'Blanking', 'Forming', 'Piercing', 'Inspection'] },
    { name: 'Compounding', steps: ['Weighing', 'Mixing', 'Extrusion', 'Pelletizing', 'QC Sampling'] },
  ];
  for (const t of processTemplates) {
    const existing = await prisma.processTemplate.findUnique({ where: { name: t.name } });
    if (!existing) {
      await prisma.processTemplate.create({
        data: { name: t.name, steps: { create: t.steps.map((p, i) => ({ stepNo: i + 1, processName: p })) } },
      });
    }
  }

  // --- Engineering BOM + Work Orders (so the Work Order page has complete data) ---
  // Reuses mat1/mat2/mat3 (MAT001-003) resolved earlier in this seed.
  // Simple schematic drawing (inline SVG) so "View Drawing" has something to show.
  const seedDrawing =
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="340"><rect width="100%" height="100%" fill="#f8fafc"/><rect x="20" y="20" width="440" height="300" fill="none" stroke="#334155" stroke-width="2"/><circle cx="240" cy="150" r="82" fill="none" stroke="#334155" stroke-width="2"/><circle cx="240" cy="150" r="30" fill="none" stroke="#334155" stroke-width="2"/><line x1="240" y1="55" x2="240" y2="245" stroke="#94a3b8"/><line x1="145" y1="150" x2="335" y2="150" stroke="#94a3b8"/><text x="40" y="305" font-family="monospace" font-size="13" fill="#334155">DC Motor V1  -  BOM-100  -  Rev A (schematic)</text></svg>`,
    );

  let seedBom = await prisma.bomList.findUnique({ where: { bomNo: 'BOM-100' } });
  if (!seedBom) {
    seedBom = await prisma.bomList.create({
      data: {
        bomNo: 'BOM-100', bomName: 'Wiper Motor Housing Assembly', productCode: 'PRD-WMH-01', productName: 'Wiper Motor Housing',
        parts: {
          create: [
            { materialId: mat1?.id ?? null, partNo: 'MAT001', partName: 'Cold Rolled Steel Sheet', quantity: 2, uom: 'kg',    level: 1, description: 'Housing frame stock' },
            { materialId: mat2?.id ?? null, partNo: 'MAT002', partName: 'Aluminium Bracket',        quantity: 4, uom: 'pcs',   level: 1, description: 'Mounting bracket' },
            { materialId: mat3?.id ?? null, partNo: 'MAT003', partName: 'ABS Resin (Black)',        quantity: 1, uom: 'kg',    level: 1, description: 'Housing cover' },
          ],
        },
        revisions: { create: [{ revNo: 'Rev A', notes: 'Initial release', drawing: seedDrawing, fileName: 'BOM-100-RevA.svg', fileType: 'image/svg+xml' }] },
      },
    });
  }
  const revA = await prisma.bomRevision.findFirst({ where: { bomListId: seedBom.id }, orderBy: { createdAt: 'desc' } });

  const machineRef: Record<string, number | null> = { m1: machine1?.id ?? null, m2: machine2?.id ?? null, m3: machine3?.id ?? null };
  const toolRef: Record<string, number | null> = { t1: tool1?.id ?? null, t2: tool2?.id ?? null };
  const [cust1, cust2, cust3] = await Promise.all([
    prisma.businessPartner.findUnique({ where: { partnerCode: 'CUST001' } }),
    prisma.businessPartner.findUnique({ where: { partnerCode: 'CUST002' } }),
    prisma.businessPartner.findUnique({ where: { partnerCode: 'CUST003' } }),
  ]);

  const seedWorkOrders = [
    {
      woNo: 'WO-20260716-0001', priority: 'High', status: 'Issued', po: 'PO-2026-1001', customerId: cust1?.id ?? null,
      product: { code: 'PRD-WMH-01', name: 'Wiper Motor Housing' },
      qty: 500, avail: 30, balance: 470, cavity: 4, length: 120.5, width: 60.25, thickness: 8,
      wps: 12.5, strip: 3.2, template: 'Injection Molding', cycle: 25.5, start: '2026-07-16', end: '2026-07-25',
      remarks: 'Rush order for key customer — prioritise on Line A. Confirm Aluminium Sheet top-up before start.',
      steps: [
        { p: 'Material Loading', m: 'm1', t: null, r: 'Dry resin 2h @ 80°C' },
        { p: 'Heating',          m: 'm1', t: null, r: 'Barrel 230°C' },
        { p: 'Injection',        m: 'm1', t: 't1', r: 'Hold pressure 45 bar' },
        { p: 'Cooling',          m: 'm1', t: null, r: '18s cooling' },
        { p: 'Ejection',         m: 'm1', t: 't1', r: null },
        { p: 'Trimming',         m: 'm3', t: null, r: 'Deburr gate' },
      ],
    },
    {
      woNo: 'WO-20260716-0002', priority: 'Medium', status: 'In Progress', po: 'PO-2026-1002', customerId: cust2?.id ?? null,
      product: { code: 'PRD-BTB-02', name: 'Battery Terminal Bracket' },
      qty: 200, avail: 150, balance: 50, cavity: 2, length: 85, width: 42.5, thickness: 5,
      wps: 8.2, strip: 2.1, template: 'Stamping', cycle: 18, start: '2026-07-14', end: '2026-07-20',
      remarks: 'Second production batch. Verify die alignment before running.',
      steps: [
        { p: 'Coil Feeding', m: 'm2', t: null, r: 'Check strip tension' },
        { p: 'Blanking',     m: 'm2', t: 't2', r: null },
        { p: 'Forming',      m: 'm2', t: 't2', r: 'Bend angle 90°' },
        { p: 'Inspection',   m: null, t: null, r: 'AQL 1.0' },
      ],
    },
    {
      woNo: 'WO-20260716-0003', priority: 'Low', status: 'Completed', po: 'PO-2026-1003', customerId: cust3?.id ?? null,
      product: { code: 'PRD-ABS-03', name: 'ABS Compound Pellet (Black)' },
      qty: 100, avail: 100, balance: 0, cavity: 1, length: 200, width: 100, thickness: 12,
      wps: 45, strip: 10, template: 'Compounding', cycle: 40, start: '2026-07-01', end: '2026-07-08',
      remarks: 'Completed ahead of schedule. QC passed, released to packing.',
      steps: [
        { p: 'Weighing',    m: null, t: null, r: 'Batch 50kg' },
        { p: 'Mixing',      m: 'm3', t: null, r: '12 min' },
        { p: 'Extrusion',   m: 'm3', t: null, r: null },
        { p: 'Pelletizing', m: 'm3', t: null, r: null },
        { p: 'QC Sampling', m: null, t: null, r: 'Pass' },
      ],
    },
  ];
  for (const w of seedWorkOrders) {
    const existing = await prisma.prodWorkOrder.findUnique({ where: { woNo: w.woNo } });
    if (existing) continue;
    await prisma.prodWorkOrder.create({
      data: {
        woNo: w.woNo, priority: w.priority, status: w.status, createdById: planner?.id ?? admin?.id ?? null,
        customerId: w.customerId,
        bomListId: seedBom.id, productCode: w.product.code, productName: w.product.name,
        drawingRevId: revA?.id ?? null, drawingRevNo: revA?.revNo ?? null,
        poReference: w.po, qtyRequested: w.qty, qtyAvailable: w.avail, balanceToProduce: w.balance,
        cavity: w.cavity, length: w.length, width: w.width, thickness: w.thickness,
        weightPerShot: w.wps, stripWeight: w.strip, processTemplate: w.template, cycleTime: w.cycle,
        startDate: new Date(w.start), endDate: new Date(w.end), remarks: w.remarks,
        steps: {
          create: w.steps.map((s, i) => ({
            stepNo: i + 1, processName: s.p,
            machineId: s.m ? machineRef[s.m] : null,
            toolId: s.t ? toolRef[s.t] : null,
            remark: s.r,
          })),
        },
      },
    });
  }

  // Units of measure + conversions (shared with the standalone seed-uom script).
  await seedUom(prisma);

  console.log('🌱 Seeding completed successfully!');
  console.log('📊 Created:');
  console.log('  - 6 Roles');
  console.log('  - 9 Departments');
  console.log('  - 7 Users');
  console.log('  - Units of Measure + Conversions');
  console.log('  - 3 Suppliers');
  console.log('  - 3 Customers');
  console.log('  - 5 Materials with batches');
  console.log('  - 3 Products with BOMs');
  console.log('  - 3 Machines');
  console.log('  - 3 Tools and 3 Moulds');
  console.log('  - 3 Work Orders');
  console.log('  - 2 Compounding Orders');
  console.log('  - 2 Production Batches');
  console.log('  - QC Records, Test Parameters, and Reject Scraps');
  console.log('  - Packing Records');
  console.log('  - 3 Maintenance Records');
  console.log('  - 5 Notifications');
  console.log('  - 1 Engineering BOM + 3 Work Orders');
}

main()
  .then(() => console.log('✅ Database seeding completed'))
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
