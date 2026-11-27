import { Module } from '@nestjs/common';
import { CapacityController } from './capacity.controller';
import { CapacityService } from './capacity.service';
import { CapacityEngineService } from './capacity-engine.service';
import { SchedulerService } from './scheduler.service';
import { ScheduleConflictService } from './schedule-conflict.service';
import { PrismaService } from '../prisma.service';

// The engine is exported so Dispatching resolves resources, hours and
// calendars the same way schedules do.
@Module({
  controllers: [CapacityController],
  providers: [CapacityService, CapacityEngineService, SchedulerService, ScheduleConflictService, PrismaService],
  exports: [CapacityEngineService],
})
export class CapacityModule {}
