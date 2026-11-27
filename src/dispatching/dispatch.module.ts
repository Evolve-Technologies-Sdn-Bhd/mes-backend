import { Module } from '@nestjs/common';
import { DispatchController } from './dispatch.controller';
import { DispatchService } from './dispatch.service';
import { DispatchReadinessService } from './dispatch-readiness.service';
import { PrismaService } from '../prisma.service';
import { CapacityModule } from '../capacity-scheduling/capacity.module';
import { PlannedWorkOrderModule } from '../planned-work-order/planned-work-order.module';
import { MaterialPlanningModule } from '../material-planning/material-planning.module';

// Dispatching reads resources and calendars through the capacity engine,
// moves operations through the work order service, and reserves material
// through the readiness engine — the same code the other pages use.
@Module({
  imports: [CapacityModule, PlannedWorkOrderModule, MaterialPlanningModule],
  controllers: [DispatchController],
  providers: [DispatchService, DispatchReadinessService, PrismaService],
  exports: [DispatchService],
})
export class DispatchModule {}
