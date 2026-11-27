import { Module } from '@nestjs/common';
import { PlannedWorkOrderController } from './planned-work-order.controller';
import { PlannedWorkOrderService } from './planned-work-order.service';
import { PlannedWorkOrderDetailService } from './planned-work-order-detail.service';
import { WorkOrderPlannerService } from './work-order-planner.service';
import { PrismaService } from '../prisma.service';
import { MaterialPlanningModule } from '../material-planning/material-planning.module';
import { NotificationsModule } from '../notifications/notifications.module';

// Exported so Production Order can cut and release work orders through the
// same code the Work Order page uses.
@Module({
  imports: [MaterialPlanningModule, NotificationsModule],
  controllers: [PlannedWorkOrderController],
  providers: [PlannedWorkOrderService, PlannedWorkOrderDetailService, WorkOrderPlannerService, PrismaService],
  exports: [PlannedWorkOrderService],
})
export class PlannedWorkOrderModule {}
