import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { CODES, EngineeringChangeService } from './engineering-change.service';
import { ORDERABLE_STATUSES } from './engineering-change.options';

// Per-tab writes for Engineering Change. Requests, affected objects and impacts
// hang off the EC and follow its edit lock; change orders and everything below
// them hang off an approved EC and drive its status from there.

const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

@Injectable()
export class EngineeringChangeDetailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly changes: EngineeringChangeService,
  ) {}

  // A request picked for a row has to belong to the same EC as the row.
  private async assertRequestOf(changeId: number, requestId?: number | null) {
    if (!requestId) return;
    const r = await this.prisma.engineeringChangeRequest.findUnique({ where: { id: requestId } });
    if (!r || r.changeId !== changeId) {
      throw new BadRequestException('That change request belongs to a different engineering change.');
    }
  }

  // ── Change requests ────────────────────────────────────────
  async createRequest(d: any) {
    if (!d.changeId) throw new BadRequestException('A change request has to belong to an engineering change.');
    await this.changes.assertEditable(d.changeId);
    const data = this.changes.requestPayload(d);
    if (!data) throw new BadRequestException('Fill in the Current Condition and Proposed Change.');
    if (!data.requester) throw new BadRequestException('Requester is required.');
    return unique('change request', CODES, async () =>
      this.prisma.engineeringChangeRequest.create({
        data: { ...data, changeId: d.changeId, requestNo: await this.changes.nextNumber('CR') } as never,
      }),
    );
  }

  async updateRequest(id: number, d: any) {
    const row = await this.prisma.engineeringChangeRequest.findUniqueOrThrow({ where: { id } });
    await this.changes.assertEditable(row.changeId);
    const data = this.changes.requestPayload(d);
    if (!data) throw new BadRequestException('Fill in the Current Condition and Proposed Change.');
    return this.prisma.engineeringChangeRequest.update({
      where: { id },
      data: { ...data, requester: data.requester || row.requester } as never,
    });
  }

  async removeRequest(id: number) {
    const row = await this.prisma.engineeringChangeRequest.findUniqueOrThrow({ where: { id } });
    await this.changes.assertEditable(row.changeId);
    return this.prisma.engineeringChangeRequest.delete({ where: { id } });
  }

  // ── Affected objects ───────────────────────────────────────
  async createObject(d: any) {
    if (!d.changeId) throw new BadRequestException('An affected object has to belong to an engineering change.');
    await this.changes.assertEditable(d.changeId);
    await this.assertRequestOf(d.changeId, d.requestId);
    const o = await this.changes.resolveObject(d);
    return this.prisma.engineeringChangeObject.create({
      data: { ...o, changeId: d.changeId, requestId: d.requestId ?? null },
    });
  }

  async updateObject(id: number, d: any) {
    const row = await this.prisma.engineeringChangeObject.findUniqueOrThrow({ where: { id } });
    await this.changes.assertEditable(row.changeId);
    await this.assertRequestOf(row.changeId, d.requestId);
    const o = await this.changes.resolveObject({ objectType: row.objectType, objectId: row.objectId, ...d });
    return this.prisma.engineeringChangeObject.update({
      where: { id },
      data: { ...o, requestId: d.requestId === undefined ? row.requestId : d.requestId },
    });
  }

  async removeObject(id: number) {
    const row = await this.prisma.engineeringChangeObject.findUniqueOrThrow({ where: { id } });
    await this.changes.assertEditable(row.changeId);
    return this.prisma.engineeringChangeObject.delete({ where: { id } });
  }

  // ── Impact assessment ──────────────────────────────────────
  async createImpact(d: any) {
    if (!d.changeId) throw new BadRequestException('An impact has to belong to an engineering change.');
    await this.changes.assertEditable(d.changeId);
    return this.prisma.engineeringChangeImpact.create({
      data: { ...this.changes.impactData(d), changeId: d.changeId } as never,
    });
  }

  async updateImpact(id: number, d: any) {
    const row = await this.prisma.engineeringChangeImpact.findUniqueOrThrow({ where: { id } });
    await this.changes.assertEditable(row.changeId);
    return this.prisma.engineeringChangeImpact.update({
      where: { id },
      data: this.changes.impactData({ ...row, ...d }) as never,
    });
  }

  async removeImpact(id: number) {
    const row = await this.prisma.engineeringChangeImpact.findUniqueOrThrow({ where: { id } });
    await this.changes.assertEditable(row.changeId);
    return this.prisma.engineeringChangeImpact.delete({ where: { id } });
  }

  // ── Change orders ──────────────────────────────────────────
  // A change order is raised against an approved EC and lists which of its
  // affected objects it carries out. Raising the first one moves the EC into
  // Implementation.
  async createOrder(d: any) {
    const change = await this.prisma.engineeringChange.findUnique({ where: { id: Number(d.changeId) || 0 } });
    if (!change) throw new BadRequestException('Pick the engineering change this order carries out.');
    if (!ORDERABLE_STATUSES.includes(change.status)) {
      throw new BadRequestException(`${change.changeNo} is ${change.status} — only an approved change can be carried out.`);
    }
    this.assertOrder(d);
    await this.assertRequestOf(change.id, d.requestId);
    const items = await this.itemRows(change.id, d.items);
    if (!items.length) throw new BadRequestException('Tick at least one affected object to implement.');
    // With no request picked, the order answers the EC's first one.
    const requestId =
      d.requestId ??
      (await this.prisma.engineeringChangeRequest.findFirst({ where: { changeId: change.id }, orderBy: { id: 'asc' } }))?.id ??
      null;

    const order = await unique('change order', CODES, async () =>
      this.prisma.engineeringChangeOrder.create({
        data: {
          ...this.orderData({ ...d, requestId }),
          changeId: change.id,
          orderNo: await this.changes.nextNumber('CO'),
          status: 'Planned',
          items: { create: items },
        } as never,
      }),
    );

    if (change.status === 'Approved') {
      await this.changes.setStatus(
        this.prisma,
        change.id,
        change.status,
        'Implementation',
        d.personInCharge,
        `Implementation started — ${order.orderNo}`,
      );
    }
    return order;
  }

  async updateOrder(id: number, d: any) {
    const order = await this.prisma.engineeringChangeOrder.findUniqueOrThrow({
      where: { id },
      include: { items: true },
    });
    this.assertOrder({ ...order, ...d });
    await this.assertRequestOf(order.changeId, d.requestId);

    if (d.items) {
      const wanted = await this.itemRows(order.changeId, d.items);
      if (!wanted.length) throw new BadRequestException('A change order needs at least one affected object.');
      const byObject = new Map(order.items.map((i) => [i.objectId, i]));
      const keep = new Set(wanted.map((w) => w.objectId));

      // A line that has been started is part of the record; it can't just
      // disappear from the order.
      const dropped = order.items.filter((i) => !keep.has(i.objectId));
      const started = dropped.find((i) => i.status !== 'Pending');
      if (started) {
        throw new BadRequestException(`${started.objectCode} is already ${started.status} — it can't be taken off the order.`);
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.engineeringChangeImplementation.deleteMany({ where: { id: { in: dropped.map((i) => i.id) } } });
        for (const w of wanted) {
          const existing = byObject.get(w.objectId);
          if (existing) {
            await tx.engineeringChangeImplementation.update({
              where: { id: existing.id },
              data: { newRevision: w.newRevision, personInCharge: w.personInCharge, dueDate: w.dueDate },
            });
          } else {
            await tx.engineeringChangeImplementation.create({ data: { ...w, orderId: id } as never });
          }
        }
      });
    }

    const updated = await this.prisma.engineeringChangeOrder.update({
      where: { id },
      data: this.orderData({ ...order, ...d }) as never,
    });
    await this.changes.syncOrder(id, d.personInCharge);
    return updated;
  }

  async removeOrder(id: number) {
    const order = await this.prisma.engineeringChangeOrder.findUniqueOrThrow({
      where: { id },
      include: { items: { select: { status: true } } },
    });
    if (order.items.some((i) => i.status !== 'Pending')) {
      throw new BadRequestException(`${order.orderNo} has work under way — it can't be deleted.`);
    }
    await this.prisma.engineeringChangeOrder.delete({ where: { id } });
    await this.changes.syncChange(order.changeId);
    return order;
  }

  private assertOrder(d: any) {
    const missing = [
      ['title', 'Change Title'],
      ['personInCharge', 'Person-in-Charge'],
      ['priority', 'Priority'],
      ['plannedStart', 'Planned Start'],
    ].find(([k]) => !trim(d[k]));
    if (missing) throw new BadRequestException(`${missing[1]} is required.`);
    if (d.plannedEnd && new Date(d.plannedEnd) < new Date(d.plannedStart)) {
      throw new BadRequestException('Planned End is before Planned Start.');
    }
  }

  private orderData(d: any) {
    return {
      requestId: d.requestId ?? null,
      title: trim(d.title),
      personInCharge: trim(d.personInCharge),
      priority: d.priority,
      plannedStart: toDate(d.plannedStart),
      plannedEnd: toDate(d.plannedEnd),
      instruction: d.instruction || null,
    };
  }

  // Each ticked line names one of the EC's affected objects. The object's type,
  // code and current revision are copied onto the line from there.
  private async itemRows(changeId: number, items: any[] = []) {
    const objects = await this.prisma.engineeringChangeObject.findMany({ where: { changeId } });
    const byId = new Map(objects.map((o) => [o.id, o]));
    return items.map((it) => {
      const o = byId.get(Number(it.objectId));
      if (!o) throw new BadRequestException('One of the ticked objects does not belong to this engineering change.');
      return {
        objectId: o.id,
        objectType: o.objectType,
        objectCode: o.objectCode,
        previousRevision: o.currentRevision,
        newRevision: trim(it.newRevision) || null,
        personInCharge: trim(it.personInCharge) || null,
        dueDate: toDate(it.dueDate),
      };
    });
  }

  // ── Implementation lines ───────────────────────────────────
  async updateImplementation(id: number, d: any) {
    const row = await this.prisma.engineeringChangeImplementation.findUniqueOrThrow({ where: { id } });
    const status = d.status ?? row.status;
    if (status === 'Completed' && !(trim(d.newRevision) ?? row.newRevision)) {
      throw new BadRequestException('Say which revision it was implemented as before marking it Completed.');
    }
    const set = (k: string, v: unknown) => (d[k] === undefined ? {} : { [k]: v });
    const updated = await this.prisma.engineeringChangeImplementation.update({
      where: { id },
      data: {
        ...set('newRevision', trim(d.newRevision) || null),
        ...set('personInCharge', trim(d.personInCharge) || null),
        ...set('dueDate', toDate(d.dueDate)),
        ...set('status', d.status),
        ...set('result', d.result || null),
        ...set('implementedBy', trim(d.implementedBy) || null),
        ...set('verification', d.verification),
        // Stamped the first time it is completed, cleared if it is reopened.
        completedAt: status === 'Completed' ? (row.completedAt ?? new Date()) : null,
      },
    });
    await this.changes.syncOrder(row.orderId, d.implementedBy);
    return updated;
  }

  async removeImplementation(id: number) {
    const row = await this.prisma.engineeringChangeImplementation.findUniqueOrThrow({ where: { id } });
    if (row.status !== 'Pending') {
      throw new BadRequestException(`${row.objectCode} is already ${row.status} — it can't be removed.`);
    }
    const left = await this.prisma.engineeringChangeImplementation.count({ where: { orderId: row.orderId } });
    if (left <= 1) throw new BadRequestException('This is the order’s last line — delete the change order instead.');
    await this.prisma.engineeringChangeImplementation.delete({ where: { id } });
    await this.changes.syncOrder(row.orderId);
    return row;
  }

  // ── Effectivity ────────────────────────────────────────────
  async createEffectivity(d: any) {
    return this.prisma.engineeringChangeEffectivity.create({ data: (await this.effectivityData(d)) as never });
  }

  async updateEffectivity(id: number, d: any) {
    const row = await this.prisma.engineeringChangeEffectivity.findUniqueOrThrow({ where: { id } });
    return this.prisma.engineeringChangeEffectivity.update({
      where: { id },
      data: (await this.effectivityData({ ...row, ...d })) as never,
    });
  }

  removeEffectivity(id: number) {
    return this.prisma.engineeringChangeEffectivity.delete({ where: { id } });
  }

  private async effectivityData(d: any) {
    const line = d.implementationId
      ? await this.prisma.engineeringChangeImplementation.findUnique({ where: { id: Number(d.implementationId) } })
      : null;
    if (!line) throw new BadRequestException('Pick the affected object this effectivity is for.');
    // The order is the line's order — taken from there so the two can't disagree.
    if (d.orderId && Number(d.orderId) !== line.orderId) {
      throw new BadRequestException('That affected object is on a different change order.');
    }
    if (!d.effectivityType) throw new BadRequestException('Effectivity Type is required.');
    if (!d.plantId) throw new BadRequestException('Plant is required.');
    if (!d.productId) throw new BadRequestException('Product is required.');
    if (!d.effectiveFrom) throw new BadRequestException('Effective From is required.');
    if (d.effectivityType !== 'Date' && !trim(d.lotNo)) {
      throw new BadRequestException(`A ${d.effectivityType} effectivity needs the ${d.effectivityType.toLowerCase()} it starts from.`);
    }
    if (d.effectiveTo && new Date(d.effectiveTo) < new Date(d.effectiveFrom)) {
      throw new BadRequestException('Effective To is before Effective From.');
    }
    return {
      orderId: line.orderId,
      implementationId: line.id,
      effectivityType: d.effectivityType,
      plantId: d.plantId,
      productId: d.productId,
      lotNo: d.effectivityType === 'Date' ? null : trim(d.lotNo),
      effectiveFrom: toDate(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
    };
  }

  // ── Change notices ─────────────────────────────────────────
  async createNotice(d: any) {
    const data = this.noticeData(d);
    return unique('change notice', CODES, async () =>
      this.prisma.engineeringChangeNotice.create({
        data: { ...data, noticeNo: trim(d.noticeNo) || (await this.changes.nextNumber('CN')) } as never,
      }),
    );
  }

  async updateNotice(id: number, d: any) {
    const row = await this.prisma.engineeringChangeNotice.findUniqueOrThrow({ where: { id } });
    return unique('change notice', CODES, () =>
      this.prisma.engineeringChangeNotice.update({
        where: { id },
        data: { ...this.noticeData({ ...row, ...d }), noticeNo: trim(d.noticeNo) || row.noticeNo } as never,
      }),
    );
  }

  removeNotice(id: number) {
    return this.prisma.engineeringChangeNotice.delete({ where: { id } });
  }

  private noticeData(d: any) {
    const missing = [
      ['orderId', 'Change Order'],
      ['title', 'Notice Title'],
      ['message', 'Notice Message'],
      ['effectiveFrom', 'Effective From'],
      ['issuedBy', 'Issued By'],
      ['issuedAt', 'Issued At'],
    ].find(([k]) => !trim(d[k]));
    if (missing) throw new BadRequestException(`${missing[1]} is required.`);
    return {
      orderId: d.orderId,
      title: trim(d.title),
      message: trim(d.message),
      effectiveFrom: toDate(d.effectiveFrom),
      issuedBy: trim(d.issuedBy),
      issuedAt: toDate(d.issuedAt),
      status: d.status || 'Draft',
      remarks: d.remarks || null,
    };
  }
}
