import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// Cost & Pricing Management — the cost side.
//
// Every rate here is an input to a product cost sheet, and every cost sheet is
// the thing a selling price is justified against. The module owns none of the
// nouns: materials, suppliers, machines, plants and units all come from the
// masters that already define them.

const toDate = (v?: string | null) => (v ? new Date(v) : null);
const req = (v?: string | null) => (v ? new Date(v) : new Date());
const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);
const dec = (v?: number | string | null) => Number(num(v) ?? 0);

const CODES: Record<string, string> = {
  cost_components_cost_code_key: 'that Cost Code',
  labour_costs_labour_rate_code_key: 'that Labour Rate Code',
  process_costs_process_code_key: 'that Process Code',
  overhead_costs_overhead_code_key: 'that Overhead Code',
  product_cost_sheets_cost_sheet_no_key: 'that Cost Sheet Number',
  product_cost_sheets_product_id_cost_version_key: 'that Cost Version for this product',
};

const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };
const materialPick = { select: { id: true, materialCode: true, materialName: true } };
const partnerPick = { select: { id: true, partnerCode: true, partnerName: true } };
const unitPick = { select: { id: true, unitCode: true, unitName: true } };

@Injectable()
export class CostingService {
  constructor(private prisma: PrismaService) {}

  // ── Cost components ────────────────────────────────────────
  components() {
    return this.prisma.costComponent.findMany({
      include: { uom: uomPick },
      orderBy: { costCode: 'asc' },
    });
  }

  createComponent(d: any) {
    return unique('cost component', CODES, () =>
      this.prisma.costComponent.create({ data: this.componentData(d) as never }),
    );
  }

  updateComponent(id: number, d: any) {
    return unique('cost component', CODES, () =>
      this.prisma.costComponent.update({ where: { id }, data: this.componentData(d) as never }),
    );
  }

  removeComponent(id: number) {
    return this.prisma.costComponent.delete({ where: { id } });
  }

  private componentData(d: any) {
    return {
      costCode: d.costCode,
      costName: d.costName,
      costCategory: d.costCategory,
      description: d.description ?? null,
      calculationMethod: d.calculationMethod,
      allocationBasis: d.allocationBasis ?? null,
      defaultRate: num(d.defaultRate),
      currency: d.currency ?? 'MYR',
      uomId: d.uomId ?? null,
      // Only carried when the method actually uses them, so a component that
      // stops being a percentage does not keep a stale base on the record.
      percentageBase: d.calculationMethod === 'Percentage' ? (d.percentageBase ?? null) : null,
      percentageValue: d.calculationMethod === 'Percentage' ? num(d.percentageValue) : null,
      formula: d.calculationMethod === 'Formula' ? (d.formula ?? null) : null,
      effectiveFrom: toDate(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Material cost ──────────────────────────────────────────
  materialCosts() {
    return this.prisma.materialCost.findMany({
      include: { material: materialPick, supplier: partnerPick, uom: uomPick },
      orderBy: [{ materialId: 'asc' }, { effectiveFrom: 'desc' }],
    });
  }

  async createMaterialCost(d: any) {
    const row = await this.prisma.materialCost.create({ data: this.materialCostData(d) as never });
    await this.recordCostChange({
      materialId: row.materialId,
      costType: row.costType,
      supplierId: row.supplierId,
      previous: null,
      next: Number(row.costAmount),
      uomId: row.costUomId,
      currency: row.currency,
      source: row.source,
      referenceNumber: row.referenceNumber,
      effectiveFrom: row.effectiveFrom,
    });
    return this.findMaterialCost(row.id);
  }

  async updateMaterialCost(id: number, d: any) {
    const before = await this.prisma.materialCost.findUniqueOrThrow({ where: { id } });
    const row = await this.prisma.materialCost.update({
      where: { id },
      data: this.materialCostData(d) as never,
    });
    // Only a movement in the number is history; renaming a remark is not.
    if (Number(before.costAmount) !== Number(row.costAmount)) {
      await this.recordCostChange({
        materialId: row.materialId,
        costType: row.costType,
        supplierId: row.supplierId,
        previous: Number(before.costAmount),
        next: Number(row.costAmount),
        uomId: row.costUomId,
        currency: row.currency,
        source: row.source,
        referenceNumber: row.referenceNumber,
        effectiveFrom: row.effectiveFrom,
      });
    }
    return this.findMaterialCost(id);
  }

  removeMaterialCost(id: number) {
    return this.prisma.materialCost.delete({ where: { id } });
  }

  private findMaterialCost(id: number) {
    return this.prisma.materialCost.findUnique({
      where: { id },
      include: { material: materialPick, supplier: partnerPick, uom: uomPick },
    });
  }

  private materialCostData(d: any) {
    return {
      materialId: d.materialId,
      costType: d.costType,
      costAmount: dec(d.costAmount),
      costUomId: d.costUomId ?? null,
      currency: d.currency ?? 'MYR',
      supplierId: d.supplierId ?? null,
      source: d.source ?? null,
      referenceNumber: d.referenceNumber ?? null,
      remarks: d.remarks ?? null,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Supplier cost ──────────────────────────────────────────
  supplierCosts() {
    return this.prisma.supplierCost.findMany({
      include: { supplier: partnerPick, material: materialPick, uom: uomPick },
      orderBy: [{ materialId: 'asc' }, { unitCost: 'asc' }],
    });
  }

  async createSupplierCost(d: any) {
    const row = await this.prisma.supplierCost.create({ data: this.supplierCostData(d) as never });
    await this.onePreferredPerMaterial(row.materialId, row.id, d.preferred);
    await this.recordCostChange({
      materialId: row.materialId,
      costType: 'Supplier Cost',
      supplierId: row.supplierId,
      previous: null,
      next: Number(row.unitCost),
      uomId: row.purchaseUomId,
      currency: row.currency,
      source: row.source,
      referenceNumber: null,
      effectiveFrom: row.effectiveFrom,
    });
    return this.prisma.supplierCost.findUnique({
      where: { id: row.id },
      include: { supplier: partnerPick, material: materialPick, uom: uomPick },
    });
  }

  async updateSupplierCost(id: number, d: any) {
    const before = await this.prisma.supplierCost.findUniqueOrThrow({ where: { id } });
    const row = await this.prisma.supplierCost.update({
      where: { id },
      data: this.supplierCostData(d) as never,
    });
    await this.onePreferredPerMaterial(row.materialId, row.id, d.preferred);
    if (Number(before.unitCost) !== Number(row.unitCost)) {
      await this.recordCostChange({
        materialId: row.materialId,
        costType: 'Supplier Cost',
        supplierId: row.supplierId,
        previous: Number(before.unitCost),
        next: Number(row.unitCost),
        uomId: row.purchaseUomId,
        currency: row.currency,
        source: row.source,
        referenceNumber: null,
        effectiveFrom: row.effectiveFrom,
      });
    }
    return this.prisma.supplierCost.findUnique({
      where: { id },
      include: { supplier: partnerPick, material: materialPick, uom: uomPick },
    });
  }

  removeSupplierCost(id: number) {
    return this.prisma.supplierCost.delete({ where: { id } });
  }

  // "Preferred" answers "which quote do we use", so it can only be true for one
  // supplier of a material — otherwise the question has two answers.
  private async onePreferredPerMaterial(materialId: number, keepId: number, preferred: boolean) {
    if (!preferred) return;
    await this.prisma.supplierCost.updateMany({
      where: { materialId, id: { not: keepId } },
      data: { preferred: false },
    });
  }

  private supplierCostData(d: any) {
    return {
      supplierId: d.supplierId,
      materialId: d.materialId,
      supplierMaterialCode: d.supplierMaterialCode ?? null,
      unitCost: dec(d.unitCost),
      currency: d.currency ?? 'MYR',
      purchaseUomId: d.purchaseUomId ?? null,
      moq: num(d.moq),
      leadTimeDays: d.leadTimeDays ?? null,
      preferred: !!d.preferred,
      source: d.source ?? null,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Cost history ───────────────────────────────────────────
  costChanges() {
    return this.prisma.costChange.findMany({
      include: { material: materialPick, supplier: partnerPick, uom: uomPick },
      orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }],
      take: 500,
    });
  }

  // Written by the cost writes above rather than by the frontend: history that
  // depends on the client remembering to post it is history with holes in it.
  private async recordCostChange(a: {
    materialId: number;
    costType: string;
    supplierId: number | null;
    previous: number | null;
    next: number;
    uomId: number | null;
    currency: string;
    source: string | null;
    referenceNumber: string | null;
    effectiveFrom: Date;
  }) {
    const variance = a.previous == null ? null : a.next - a.previous;
    const variancePercent =
      a.previous == null || a.previous === 0 ? null : ((a.next - a.previous) / a.previous) * 100;

    // The figure that was current for this material and cost type is now the
    // old one; only the newest row reads as In Use.
    await this.prisma.costChange.updateMany({
      where: { materialId: a.materialId, costType: a.costType, status: 'In Use' },
      data: { status: 'Superseded', effectiveTo: a.effectiveFrom },
    });

    await this.prisma.costChange.create({
      data: {
        materialId: a.materialId,
        costType: a.costType,
        supplierId: a.supplierId,
        previousCost: a.previous,
        newCost: a.next,
        variance,
        variancePercent,
        uomId: a.uomId,
        currency: a.currency,
        source: a.source,
        referenceNumber: a.referenceNumber,
        changedBy: 'System',
        effectiveFrom: a.effectiveFrom,
        status: 'In Use',
      },
    });
  }

  // ── Labour cost ────────────────────────────────────────────
  labourCosts() {
    return this.prisma.labourCost.findMany({
      include: { plant: unitPick, uom: uomPick },
      orderBy: { labourRateCode: 'asc' },
    });
  }

  createLabourCost(d: any) {
    return unique('labour rate', CODES, () =>
      this.prisma.labourCost.create({ data: this.labourData(d) as never }),
    );
  }

  updateLabourCost(id: number, d: any) {
    return unique('labour rate', CODES, () =>
      this.prisma.labourCost.update({ where: { id }, data: this.labourData(d) as never }),
    );
  }

  removeLabourCost(id: number) {
    return this.prisma.labourCost.delete({ where: { id } });
  }

  private labourData(d: any) {
    return {
      labourRateCode: d.labourRateCode,
      roleSkill: d.roleSkill,
      plantId: d.plantId ?? null,
      rateType: d.rateType ?? 'Standard',
      standardRate: dec(d.standardRate),
      overtimeRate: num(d.overtimeRate),
      weekendRate: num(d.weekendRate),
      holidayRate: num(d.holidayRate),
      currency: d.currency ?? 'MYR',
      rateUomId: d.rateUomId ?? null,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Machine cost ───────────────────────────────────────────
  machineCosts() {
    return this.prisma.machineCost.findMany({
      include: {
        equipment: { select: { id: true, equipmentCode: true, equipmentName: true, organizationUnitId: true } },
        workCenter: unitPick,
        uom: uomPick,
      },
      orderBy: { equipmentId: 'asc' },
    });
  }

  async createMachineCost(d: any) {
    return this.prisma.machineCost.create({
      data: (await this.machineData(d)) as never,
      include: { equipment: true, workCenter: unitPick, uom: uomPick },
    });
  }

  async updateMachineCost(id: number, d: any) {
    return this.prisma.machineCost.update({
      where: { id },
      data: (await this.machineData(d)) as never,
      include: { equipment: true, workCenter: unitPick, uom: uomPick },
    });
  }

  removeMachineCost(id: number) {
    return this.prisma.machineCost.delete({ where: { id } });
  }

  private async machineData(d: any) {
    const parts = [
      num(d.depreciationRate),
      num(d.energyRate),
      num(d.maintenanceRate),
      num(d.toolingRate),
      num(d.operatorAllocation),
      num(d.otherRate),
    ];
    // Recomputed on every write, never taken from the client: the whole point
    // of showing the six parts is that the total is explained by them.
    const totalRate = parts.reduce((sum: number, v) => sum + (v ?? 0), 0);

    // The work centre is where the machine already lives. Asking again would be
    // a second place for the same fact to be wrong.
    let workCenterId = d.workCenterId ?? null;
    if (!workCenterId && d.equipmentId) {
      const eq = await this.prisma.equipment.findUnique({
        where: { id: d.equipmentId },
        select: { organizationUnitId: true },
      });
      workCenterId = eq?.organizationUnitId ?? null;
    }

    return {
      equipmentId: d.equipmentId,
      workCenterId,
      currency: d.currency ?? 'MYR',
      rateUomId: d.rateUomId ?? null,
      depreciationRate: parts[0],
      energyRate: parts[1],
      maintenanceRate: parts[2],
      toolingRate: parts[3],
      operatorAllocation: parts[4],
      otherRate: parts[5],
      totalRate,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Process cost ───────────────────────────────────────────
  processCosts() {
    return this.prisma.processCost.findMany({
      include: { workCenter: unitPick, subcontractor: partnerPick, uom: uomPick },
      orderBy: { processCode: 'asc' },
    });
  }

  createProcessCost(d: any) {
    return unique('process', CODES, () =>
      this.prisma.processCost.create({ data: this.processData(d) as never }),
    );
  }

  updateProcessCost(id: number, d: any) {
    return unique('process', CODES, () =>
      this.prisma.processCost.update({ where: { id }, data: this.processData(d) as never }),
    );
  }

  removeProcessCost(id: number) {
    return this.prisma.processCost.delete({ where: { id } });
  }

  private processData(d: any) {
    const external = !!d.external;
    return {
      processCode: d.processCode,
      processName: d.processName,
      workCenterId: d.workCenterId ?? null,
      external,
      costingMethod: d.costingMethod,
      setupCost: num(d.setupCost),
      runRate: dec(d.runRate),
      costUomId: d.costUomId ?? null,
      minimumCharge: num(d.minimumCharge),
      currency: d.currency ?? 'MYR',
      // An in-house operation has no subcontractor; keeping one would leave a
      // partner attached to work they do not do.
      subcontractorId: external ? (d.subcontractorId ?? null) : null,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Overhead cost ──────────────────────────────────────────
  overheadCosts() {
    return this.prisma.overheadCost.findMany({
      include: { plant: unitPick, uom: uomPick },
      orderBy: { overheadCode: 'asc' },
    });
  }

  createOverheadCost(d: any) {
    return unique('overhead', CODES, () =>
      this.prisma.overheadCost.create({ data: this.overheadData(d) as never }),
    );
  }

  updateOverheadCost(id: number, d: any) {
    return unique('overhead', CODES, () =>
      this.prisma.overheadCost.update({ where: { id }, data: this.overheadData(d) as never }),
    );
  }

  removeOverheadCost(id: number) {
    return this.prisma.overheadCost.delete({ where: { id } });
  }

  private overheadData(d: any) {
    return {
      overheadCode: d.overheadCode,
      overheadName: d.overheadName,
      overheadType: d.overheadType,
      allocationBasis: d.allocationBasis,
      rate: dec(d.rate),
      rateType: d.rateType ?? 'Amount',
      costUomId: d.costUomId ?? null,
      currency: d.currency ?? 'MYR',
      plantId: d.plantId ?? null,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
      remarks: d.remarks ?? null,
    };
  }
  // What a part costs right now, for the Bill of Material's Cost Reference.
  //
  // A material's cost comes from its cost rows, a product's from its latest
  // released cost sheet. Only a row in force today counts — an expired price is
  // not what the BOM should be costed at. The BOM snapshots whatever this
  // returns, so a later price move does not silently restate an old BOM.
  async currentCost(materialId?: number, productId?: number) {
    const today = new Date();
    const inForce = {
      effectiveFrom: { lte: today },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }],
    };

    if (materialId) {
      const rows = await this.prisma.materialCost.findMany({
        where: { materialId, status: 'Active', ...inForce },
        orderBy: { effectiveFrom: 'desc' },
        include: { uom: { select: { id: true, symbol: true } } },
      });
      if (!rows.length) return null;
      // A material carries several costs at once — a standard cost to plan with
      // and a purchase cost to compare against. The BOM plans, so standard wins
      // where there is one.
      const row = rows.find((r) => r.costType === 'Standard') ?? rows[0];
      return {
        source: row.source ?? `${row.costType} Cost`,
        costVersion: row.referenceNumber ?? null,
        unitCost: Number(row.costAmount),
        currency: row.currency,
        effectiveFrom: row.effectiveFrom,
        uom: row.uom,
      };
    }

    if (productId) {
      const sheet = await this.prisma.productCostSheet.findFirst({
        where: { productId, status: 'Released', ...inForce },
        orderBy: { effectiveFrom: 'desc' },
      });
      if (!sheet) return null;
      return {
        source: 'Cost Sheet',
        costVersion: sheet.costVersion,
        unitCost: Number(sheet.unitCost),
        currency: sheet.currency,
        effectiveFrom: sheet.effectiveFrom,
        uom: null,
      };
    }

    return null;
  }

}
