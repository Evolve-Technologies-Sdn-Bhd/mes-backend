import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface MaintenanceDto {
  machineId: number;
  scheduledDate: string;
  maintenanceType: string;
  assignedTo: number;
  status: string;
  description?: string | null;
  remarks?: string | null;
}

// Machine (with its department) + the assigned technician, so the UI can show
// names and the machine's department without extra lookups. The performed_by /
// performed_at columns still exist in the DB but are not exposed via this API.
const include = {
  machine: { include: { department: true } },
  technician: {
    select: { id: true, fullName: true, username: true, avatar: true, avatarBg: true },
  },
};

type MaintenanceWithMachine = { assignedTo: number; maintenanceType: string; scheduledDate: Date; machine: { equipmentName: string } | null };

@Injectable()
export class MaintenanceService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  findAll() {
    return this.prisma.maintenance.findMany({ include, orderBy: { scheduledDate: 'desc' } });
  }

  findOne(id: number) {
    return this.prisma.maintenance.findUnique({ where: { id }, include });
  }

  // Notify the technician a job has landed in their queue.
  private notifyAssignment(m: MaintenanceWithMachine) {
    return this.notifications.create({
      userId: m.assignedTo,
      type: 'maintenance',
      title: `Maintenance assigned: ${m.machine?.equipmentName ?? "Machine"}`,
      body: `${m.maintenanceType} maintenance scheduled for ${m.scheduledDate.toLocaleDateString('en-GB')}.`,
      link: '/maintenancemgt/maintenanceList',
    });
  }

  async create(data: MaintenanceDto) {
    const created = await this.prisma.maintenance.create({
      data: {
        machineId: data.machineId,
        scheduledDate: new Date(data.scheduledDate),
        maintenanceType: data.maintenanceType,
        assignedTo: data.assignedTo,
        status: data.status,
        description: data.description ?? null,
        remarks: data.remarks ?? null,
      },
      include,
    });
    await this.notifyAssignment(created);
    return created;
  }

  async update(id: number, data: Partial<MaintenanceDto>) {
    const existing = await this.prisma.maintenance.findUniqueOrThrow({ where: { id } });
    const updated = await this.prisma.maintenance.update({
      where: { id },
      data: {
        ...(data.machineId !== undefined && { machineId: data.machineId }),
        ...(data.scheduledDate !== undefined && { scheduledDate: new Date(data.scheduledDate) }),
        ...(data.maintenanceType !== undefined && { maintenanceType: data.maintenanceType }),
        ...(data.assignedTo !== undefined && { assignedTo: data.assignedTo }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
      },
      include,
    });
    // Only notify when the job is handed to a different technician.
    if (data.assignedTo !== undefined && data.assignedTo !== existing.assignedTo) {
      await this.notifyAssignment(updated);
    }
    return updated;
  }

  remove(id: number) {
    return this.prisma.maintenance.delete({ where: { id } });
  }
}
