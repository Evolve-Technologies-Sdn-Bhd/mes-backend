import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ExecutionService } from '../terminal/execution.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [ReportsController],
  // ExecutionService only reads; its reject / scrap rule is shared, not copied.
  providers: [ReportsService, ExecutionService, PrismaService],
  // Dashboards chart the same rows the reports list.
  exports: [ReportsService],
})
export class ReportsModule {}
