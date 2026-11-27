import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { EngineeringChangeCatalogService } from './engineering-change-catalog.service';
import { canTransition, LOCKED_STATUSES, SOURCE_MODULE } from './engineering-change.options';

// Engineering Change — the EC header, the Add Engineering Change wizard, the
// per-tab reads and the status workflow.
//
// The rule that matters is the workflow: an EC is only carried out once it is
// approved, and what was approved stops being editable. Change orders then
// drive the rest — raising the first one starts implementation, and finishing
// the last one completes the EC — so the status always says where the change
// really is rather than where somebody last set it.

const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

export const CODES: Record<string, string> = {
  engineering_changes_change_no_key: 'that Change Number',
  engineering_change_requests_request_no_key: 'that Request Number',
  engineering_change_orders_order_no_key: 'that Change Order Number',
  engineering_change_notices_notice_no_key: 'that Notice Number',
};

const changePick = { select: { id: true, changeNo: true, title: true, status: true } };
const requestPick = { select: { id: true, requestNo: true } };
const orderPick = { select: { id: true, orderNo: true, title: true, changeId: true } };

type Prefix = 'EC' | 'CR' | 'CO' | 'CN';
type Tx = Prisma.TransactionClient | PrismaService;

@Injectable()
export class EngineeringChangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: EngineeringChangeCatalogService,
  ) {}

  // ── Numbering ──────────────────────────────────────────────
  // PREFIX-YYYY-NNNNN, counting up within the year. The numbers are zero-padded
  // to one width, so the highest string is also the highest number.
  async nextNumber(prefix: Prefix, tx: Tx = this.prisma): Promise<string> {
    const start = `${prefix}-${new Date().getFullYear()}-`;
    const where = (field: string) => ({ [field]: { startsWith: start } });
    const orderBy = (field: string) => ({ [field]: 'desc' as const });
    let last: string | undefined;
    if (prefix === 'EC') {
      last = (await tx.engineeringChange.findFirst({ where: where('changeNo'), orderBy: orderBy('changeNo') }))?.changeNo;
    } else if (prefix === 'CR') {
      last = (await tx.engineeringChangeRequest.findFirst({ where: where('requestNo'), orderBy: orderBy('requestNo') }))?.requestNo;
    } else if (prefix === 'CO') {
      last = (await tx.engineeringChangeOrder.findFirst({ where: where('orderNo'), orderBy: orderBy('orderNo') }))?.orderNo;
    } else {
      last = (await tx.engineeringChangeNotice.findFirst({ where: where('noticeNo'), orderBy: orderBy('noticeNo') }))?.noticeNo;
    }
    const n = last ? parseInt(last.slice(start.length), 10) || 0 : 0;
    return `${start}${String(n + 1).padStart(5, '0')}`;
  }

  // What the next of each would be called, so the forms can show the number
  // they are about to get instead of a blank "automatic".
  async nextNumbers() {
    const [changeNo, requestNo, orderNo, noticeNo] = await Promise.all([
      this.nextNumber('EC'),
      this.nextNumber('CR'),
      this.nextNumber('CO'),
      this.nextNumber('CN'),
    ]);
    return { changeNo, requestNo, orderNo, noticeNo };
  }

  // ── Reads ──────────────────────────────────────────────────
  async changes() {
    const rows = await this.prisma.engineeringChange.findMany({
      orderBy: { changeNo: 'desc' },
      include: {
        _count: { select: { objects: true, requests: true, impacts: true, orders: true } },
        orders: { select: { effectivities: { select: { effectiveFrom: true } } } },
      },
    });
    // Effective From is the earliest date any of its change orders makes the
    // change effective — worked out here rather than stored twice.
    return rows.map(({ orders, ...r }) => {
      const dates = orders.flatMap((o) => o.effectivities.map((e) => e.effectiveFrom.getTime()));
      return {
        ...r,
        affectedObjects: r._count.objects,
        effectiveFrom: dates.length ? new Date(Math.min(...dates)) : null,
      };
    });
  }

  change(id: number) {
    return this.prisma.engineeringChange.findUniqueOrThrow({
      where: { id },
      include: {
        requests: { orderBy: { id: 'asc' } },
        objects: { orderBy: { id: 'asc' }, include: { request: requestPick } },
        impacts: { orderBy: { id: 'asc' } },
      },
    });
  }

  requests(changeId?: number) {
    return this.prisma.engineeringChangeRequest.findMany({
      where: changeId ? { changeId } : undefined,
      orderBy: { requestNo: 'desc' },
      include: { change: changePick, _count: { select: { objects: true } } },
    });
  }

  objects(changeId?: number) {
    return this.prisma.engineeringChangeObject
      .findMany({
        where: changeId ? { changeId } : undefined,
        orderBy: [{ changeId: 'desc' }, { id: 'asc' }],
        include: { change: changePick, request: requestPick },
      })
      .then((rows) => rows.map((o) => ({ ...o, objectKey: o.objectId ? `${o.objectType}:${o.objectId}` : null })));
  }

  impacts(changeId?: number) {
    return this.prisma.engineeringChangeImpact.findMany({
      where: changeId ? { changeId } : undefined,
      orderBy: [{ changeId: 'desc' }, { id: 'asc' }],
      include: { change: changePick },
    });
  }

  async orders(changeId?: number) {
    const rows = await this.prisma.engineeringChangeOrder.findMany({
      where: changeId ? { changeId } : undefined,
      orderBy: { orderNo: 'desc' },
      include: {
        change: changePick,
        request: requestPick,
        items: { orderBy: { id: 'asc' } },
      },
    });
    return rows.map((o) => {
      const done = o.items.filter((i) => i.status === 'Completed').length;
      return { ...o, affectedObjects: o.items.length, progress: `${done}/${o.items.length}` };
    });
  }

  order(id: number) {
    return this.prisma.engineeringChangeOrder.findUniqueOrThrow({
      where: { id },
      include: { change: changePick, request: requestPick, items: { orderBy: { id: 'asc' } } },
    });
  }

  async implementations(orderId?: number) {
    const rows = await this.prisma.engineeringChangeImplementation.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: [{ orderId: 'desc' }, { id: 'asc' }],
      include: { order: orderPick },
    });
    return rows.map((i) => this.decorateImplementation(i));
  }

  private decorateImplementation<T extends { objectType: string; objectCode: string; status: string; newRevision: string | null }>(i: T) {
    return {
      ...i,
      sourceModule: SOURCE_MODULE[i.objectType] ?? i.objectType,
      // Nothing has been implemented until the line is started.
      implementedRevision: i.status === 'Pending' ? null : i.newRevision,
    };
  }

  async effectivities(orderId?: number) {
    const rows = await this.prisma.engineeringChangeEffectivity.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: [{ orderId: 'desc' }, { effectiveFrom: 'asc' }],
      include: {
        order: orderPick,
        implementation: { select: { id: true, objectType: true, objectCode: true, newRevision: true, status: true } },
        plant: { select: { id: true, unitCode: true, unitName: true } },
        product: { select: { id: true, productCode: true, productName: true } },
      },
    });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return rows.map((e) => ({
      ...e,
      status: this.effectivityStatus(e, today),
      // A lot-based rule starts with a lot, not a date — that is what the list
      // should say it starts from.
      startsFrom: e.effectivityType === 'Date' ? null : e.lotNo,
    }));
  }

  // Not stored. A date rule is Scheduled until its date, Active through its end
  // date and Expired after it. A lot / serial / work-order rule applies once the
  // change itself has been carried out.
  private effectivityStatus(
    e: { effectivityType: string; effectiveFrom: Date; effectiveTo: Date | null; implementation: { status: string } },
    today: Date,
  ) {
    if (e.effectivityType === 'Date') {
      if (e.effectiveFrom > today) return 'Scheduled';
      if (e.effectiveTo && e.effectiveTo < today) return 'Expired';
      return 'Active';
    }
    return e.implementation.status === 'Completed' ? 'Active' : 'Pending';
  }

  notices(orderId?: number) {
    return this.prisma.engineeringChangeNotice.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: { noticeNo: 'desc' },
      include: { order: orderPick },
    });
  }

  history(changeId?: number) {
    return this.prisma.engineeringChangeHistory.findMany({
      where: changeId ? { changeId } : undefined,
      orderBy: { changedAt: 'desc' },
      take: 500,
      include: { change: changePick },
    });
  }

  // ── Guards ─────────────────────────────────────────────────
  // What is up for approval, or already approved, is what people signed off.
  // Changing it underneath them would make the approval mean nothing.
  async assertEditable(changeId: number, tx: Tx = this.prisma) {
    const c = await tx.engineeringChange.findUnique({
      where: { id: changeId },
      select: { changeNo: true, status: true },
    });
    if (!c) throw new BadRequestException('That engineering change no longer exists.');
    if (LOCKED_STATUSES.includes(c.status)) {
      throw new BadRequestException(
        `${c.changeNo} is ${c.status} — return it to Draft before changing what it covers.`,
      );
    }
  }

  // Turns `{ objectKey }` or `{ objectType, objectId }` into the object's code
  // and current revision, read from the system.
  async resolveObject(d: any) {
    let type: string | undefined = d.objectType;
    let id: number | undefined = d.objectId == null ? undefined : Number(d.objectId);
    if (d.objectKey) {
      const [t, i] = String(d.objectKey).split(':');
      type = t;
      id = Number(i);
    }
    if (!type) throw new BadRequestException('Every affected object needs an object type.');
    if (!id) throw new BadRequestException(`Pick the ${type.replace(/_/g, ' ').toLowerCase()} this change affects.`);
    const hit = await this.catalog.resolve(type, id);
    if (!hit) throw new BadRequestException(`That ${type.replace(/_/g, ' ').toLowerCase()} no longer exists.`);
    if (!d.changeAction) throw new BadRequestException(`Pick a change action for ${hit.code}.`);
    return {
      objectType: hit.type,
      objectId: hit.id,
      objectCode: hit.code,
      currentRevision: hit.currentRevision,
      changeAction: d.changeAction,
    };
  }

  // ── Wizard: create ─────────────────────────────────────────
  // Change information, the change request, the affected objects and the
  // impact assessment arrive together and are saved together — a half-saved
  // EC with no request behind it is worse than none.
  async create(d: any) {
    this.assertHeader(d);
    const objects = await Promise.all((d.objects ?? []).map((o: any) => this.resolveObject(o)));
    const request = this.requestPayload(d.request);

    return unique('engineering change', CODES, () =>
      this.prisma.$transaction(async (tx) => {
        const change = await tx.engineeringChange.create({
          data: {
            changeNo: trim(d.changeNo) || (await this.nextNumber('EC', tx)),
            ...this.headerData(d),
            status: 'Draft',
            createdBy: d.createdBy ?? null,
          } as never,
        });

        let requestId: number | null = null;
        if (request) {
          const r = await tx.engineeringChangeRequest.create({
            data: {
              ...request,
              changeId: change.id,
              requestNo: await this.nextNumber('CR', tx),
              requester: request.requester || change.requester,
            } as never,
          });
          requestId = r.id;
        }

        for (const o of objects) {
          await tx.engineeringChangeObject.create({ data: { ...o, changeId: change.id, requestId } });
        }
        for (const i of d.impacts ?? []) {
          await tx.engineeringChangeImpact.create({ data: { ...this.impactData(i), changeId: change.id } as never });
        }

        await tx.engineeringChangeHistory.create({
          data: { changeId: change.id, previousStatus: null, newStatus: 'Draft', changedBy: d.createdBy ?? change.requester, reason: 'Change created' },
        });
        return change;
      }),
    );
  }

  // ── Wizard: edit ───────────────────────────────────────────
  // The edit form shows all four steps on one page. Lists are matched by id:
  // rows that came back are updated, new rows are added and rows that were
  // removed are deleted.
  async update(id: number, d: any) {
    await this.assertEditable(id);
    this.assertHeader(d);
    const objects = await Promise.all(
      (d.objects ?? []).map(async (o: any) => ({ id: o.id ?? null, ...(await this.resolveObject(o)) })),
    );
    const request = this.requestPayload(d.request);

    return unique('engineering change', CODES, () =>
      this.prisma.$transaction(async (tx) => {
        const change = await tx.engineeringChange.update({
          where: { id },
          data: { ...(trim(d.changeNo) ? { changeNo: trim(d.changeNo) } : {}), ...this.headerData(d) } as never,
        });

        let requestId: number | null = d.request?.id ?? null;
        if (request && requestId) {
          await tx.engineeringChangeRequest.update({ where: { id: requestId }, data: request as never });
        } else if (request) {
          const r = await tx.engineeringChangeRequest.create({
            data: {
              ...request,
              changeId: id,
              requestNo: await this.nextNumber('CR', tx),
              requester: request.requester || change.requester,
            } as never,
          });
          requestId = r.id;
        }

        const keepObjects = objects.filter((o) => o.id).map((o) => o.id as number);
        await tx.engineeringChangeObject.deleteMany({ where: { changeId: id, id: { notIn: keepObjects } } });
        for (const { id: objectId, ...o } of objects) {
          if (objectId) await tx.engineeringChangeObject.update({ where: { id: objectId }, data: o });
          else await tx.engineeringChangeObject.create({ data: { ...o, changeId: id, requestId } });
        }

        const impacts = d.impacts ?? [];
        const keepImpacts = impacts.filter((i: any) => i.id).map((i: any) => i.id as number);
        await tx.engineeringChangeImpact.deleteMany({ where: { changeId: id, id: { notIn: keepImpacts } } });
        for (const i of impacts) {
          if (i.id) await tx.engineeringChangeImpact.update({ where: { id: i.id }, data: this.impactData(i) as never });
          else await tx.engineeringChangeImpact.create({ data: { ...this.impactData(i), changeId: id } as never });
        }
        return change;
      }),
    );
  }

  async remove(id: number) {
    const c = await this.prisma.engineeringChange.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { orders: true } } },
    });
    if (c._count.orders) {
      throw new BadRequestException(
        `${c.changeNo} already has change orders — cancel it instead, so the record of what was done stays.`,
      );
    }
    return this.prisma.engineeringChange.delete({ where: { id } });
  }

  private assertHeader(d: any) {
    const missing = [
      ['title', 'Change Title'],
      ['changeType', 'Change Type'],
      ['requester', 'Requester'],
      ['priority', 'Priority'],
      ['requestedDate', 'Requested Date'],
    ].find(([k]) => !trim(d[k]));
    if (missing) throw new BadRequestException(`${missing[1]} is required.`);
  }

  private headerData(d: any) {
    return {
      title: trim(d.title),
      changeType: d.changeType,
      description: d.description || null,
      requester: trim(d.requester),
      priority: d.priority,
      requestedDate: toDate(d.requestedDate),
    };
  }

  // The request step is optional in the sense that an empty one is skipped,
  // but a half-filled one is a mistake worth saying so.
  requestPayload(r: any) {
    if (!r) return null;
    const filled = ['currentCondition', 'proposedChange', 'changeReason'].some((k) => trim(r[k]));
    if (!filled) return null;
    if (!trim(r.currentCondition)) throw new BadRequestException('The change request needs its Current Condition.');
    if (!trim(r.proposedChange)) throw new BadRequestException('The change request needs its Proposed Change.');
    if (!r.requestedDate) throw new BadRequestException('The change request needs a Requested Date.');
    return {
      currentCondition: trim(r.currentCondition),
      proposedChange: trim(r.proposedChange),
      changeReason: r.changeReason || null,
      requester: trim(r.requester) || '',
      requestedDate: toDate(r.requestedDate),
    };
  }

  impactData(i: any) {
    if (!i.impactType) throw new BadRequestException('Every impact needs an Impact Type.');
    if (!i.riskLevel) throw new BadRequestException('Every impact needs a Risk Level.');
    return {
      impactType: i.impactType,
      description: i.description || null,
      riskLevel: i.riskLevel,
      mitigationAction: i.mitigationAction || null,
      assessedBy: i.assessedBy || null,
    };
  }

  // ── Status workflow ────────────────────────────────────────
  // Every status change — from the row menu or as a side effect of a change
  // order — comes through here, so each one passes the same gate and lands in
  // the history.
  async changeStatus(id: number, next: string, by?: string, reason?: string) {
    const c = await this.prisma.engineeringChange.findUniqueOrThrow({
      where: { id },
      include: {
        _count: { select: { requests: true, objects: true, impacts: true } },
        orders: { select: { status: true } },
      },
    });
    if (c.status === next) throw new BadRequestException(`${c.changeNo} is already ${next}.`);
    if (!canTransition(c.status, next)) {
      throw new BadRequestException(`A ${c.status} change cannot go straight to ${next}.`);
    }

    // Each gate asks for what the next people in line need to do their job.
    if (next === 'Submitted') {
      if (!c._count.requests) throw new BadRequestException('Add a change request before submitting.');
      if (!c._count.objects) throw new BadRequestException('Name at least one affected object before submitting.');
    }
    if (next === 'Pending Approval' && !c._count.impacts) {
      throw new BadRequestException('Complete the impact assessment before sending for approval.');
    }
    if (next === 'Implementation' && !c.orders.length) {
      throw new BadRequestException('Raise a change order to start implementation.');
    }
    if (next === 'Completed') {
      const open = c.orders.filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled');
      if (!c.orders.length || open.length) {
        throw new BadRequestException(`${open.length || 'No'} change order(s) still open.`);
      }
    }

    return this.setStatus(this.prisma, id, c.status, next, by, reason);
  }

  async setStatus(tx: Tx, id: number, from: string, to: string, by?: string | null, reason?: string | null) {
    const updated = await tx.engineeringChange.update({ where: { id }, data: { status: to } });
    await tx.engineeringChangeHistory.create({
      data: { changeId: id, previousStatus: from, newStatus: to, changedBy: by || null, reason: reason || null },
    });
    return updated;
  }

  // A change order's status follows its lines, and the EC follows its orders:
  // the last order finished completes the EC, and reopening one takes it back.
  async syncOrder(orderId: number, by?: string | null) {
    const o = await this.prisma.engineeringChangeOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: { select: { status: true } } },
    });
    if (o.status !== 'Cancelled') {
      const all = o.items.length > 0 && o.items.every((i) => i.status === 'Completed');
      const started = o.items.some((i) => i.status !== 'Pending');
      const status = all ? 'Completed' : started ? 'In Progress' : 'Planned';
      if (status !== o.status) {
        await this.prisma.engineeringChangeOrder.update({ where: { id: orderId }, data: { status } });
      }
    }
    await this.syncChange(o.changeId, by);
  }

  async syncChange(changeId: number, by?: string | null) {
    const c = await this.prisma.engineeringChange.findUniqueOrThrow({
      where: { id: changeId },
      include: { orders: { select: { status: true, orderNo: true } } },
    });
    const live = c.orders.filter((o) => o.status !== 'Cancelled');
    const allDone = live.length > 0 && live.every((o) => o.status === 'Completed');
    if (c.status === 'Implementation' && allDone) {
      await this.setStatus(this.prisma, changeId, c.status, 'Completed', by, 'All change orders completed');
    } else if (c.status === 'Completed' && !allDone) {
      await this.setStatus(this.prisma, changeId, c.status, 'Implementation', by, 'A change order was reopened');
    }
  }
}
