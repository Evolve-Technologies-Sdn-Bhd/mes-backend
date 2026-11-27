import { Module } from '@nestjs/common';
import { TerminalController } from './terminal.controller';
import { TerminalService } from './terminal.service';
import { TerminalActivityService } from './terminal-activity.service';
import { ExecutionController } from './execution.controller';
import { ExecutionService } from './execution.service';
import { MaterialExecutionController } from './material-execution.controller';
import { MaterialExecutionService } from './material-execution.service';
import { WipController } from './wip.controller';
import { WipService } from './wip.service';
import { ShopFloorController } from './shop-floor.controller';
import { ShopFloorService } from './shop-floor.service';
import { TraceabilityController } from './traceability.controller';
import { TraceabilityService } from './traceability.service';
import { PrismaService } from '../prisma.service';
import { DispatchModule } from '../dispatching/dispatch.module';
import { MaterialRequisitionsModule } from '../material-requisitions/material-requisitions.module';
import { QualityModule } from '../quality/quality.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { MaintenanceRequestModule } from '../maintenance-request/maintenance-request.module';

// The terminal moves dispatch items through the dispatch service, so the
// operation, work order and production order follow the same way they do from
// the Dispatching page. Replenishment raises a requisition the same way.
@Module({
  imports: [DispatchModule, MaterialRequisitionsModule, QualityModule, NotificationsModule, MaintenanceRequestModule],
  controllers: [TerminalController, ExecutionController, MaterialExecutionController, WipController, ShopFloorController, TraceabilityController],
  providers: [TerminalService, TerminalActivityService, ExecutionService, MaterialExecutionService, WipService, ShopFloorService, TraceabilityService, PrismaService],
})
export class TerminalModule {}
