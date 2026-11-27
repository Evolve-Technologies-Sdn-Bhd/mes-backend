import { Module } from '@nestjs/common';
import { MaterialPlanningController } from './material-planning.controller';
import { MaterialPlanningService } from './material-planning.service';
import { MaterialReadinessService } from './material-readiness.service';
import { PrismaService } from '../prisma.service';

// The readiness engine is exported so the work order planner reserves and
// checks material through the same code this page uses.
@Module({
  controllers: [MaterialPlanningController],
  providers: [MaterialPlanningService, MaterialReadinessService, PrismaService],
  exports: [MaterialReadinessService],
})
export class MaterialPlanningModule {}
