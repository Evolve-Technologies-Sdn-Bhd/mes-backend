import { Module } from '@nestjs/common';
import { DashboardsController, GuidesController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';
import { DashboardDataService } from './dashboard-data.service';
import { GuidesService } from './guides.service';
import { PrismaService } from '../prisma.service';
import { ReportsModule } from '../reports/reports.module';
import { NotificationsModule } from '../notifications/notifications.module';

// Home: the boards people build and share, the data their charts draw on, and
// the step-by-step guides.
@Module({
  imports: [ReportsModule, NotificationsModule],
  controllers: [DashboardsController, GuidesController],
  providers: [DashboardsService, DashboardDataService, GuidesService, PrismaService],
})
export class DashboardsModule {}
