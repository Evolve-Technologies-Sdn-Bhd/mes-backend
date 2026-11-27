import { Module } from '@nestjs/common';
import { MaterialModule } from './material/material.module';
import { PrismaService } from './prisma.service';
import { AssetModule } from './assets/asset.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { DowntimeModule } from './downtime/downtime.module';
import { NotificationsModule } from './notifications/notifications.module';
import { TasksModule } from './tasks/tasks.module';
import { PartnerModule } from './partners/partner.module';
import { ProductModule } from './product/product.module';
import { CostingModule } from './costing/costing.module';
import { WorkInstructionModule } from './work-instruction/work-instruction.module';
import { RecipeModule } from './recipe/recipe.module';
import { EngineeringChangeModule } from './engineering-change/engineering-change.module';
import { ProductionOrderModule } from './production-order/production-order.module';
import { PlannedWorkOrderModule } from './planned-work-order/planned-work-order.module';
import { MaterialPlanningModule } from './material-planning/material-planning.module';
import { CapacityModule } from './capacity-scheduling/capacity.module';
import { DispatchModule } from './dispatching/dispatch.module';
import { TerminalModule } from './terminal/terminal.module';
import { QualityModule } from './quality/quality.module';
import { MaintenanceRequestModule } from './maintenance-request/maintenance-request.module';
import { PmModule } from './preventive-maintenance/pm.module';
import { MwoModule } from './maintenance-work-order/mwo.module';
import { CalModule } from './calibration/cal.module';
import { HistoryModule } from './maintenance-history/history.module';
import { ReportsModule } from './reports/reports.module';
import { DashboardsModule } from './dashboards/dashboards.module';
import { RoutingModule } from './routing/routing.module';
import { FloorPlanModule } from './floorplan/floorplan.module';
import { BomModule } from './bom/bom.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';
import { IpqcModule } from './ipqc/ipqc.module';
import { OqcModule } from './oqc/oqc.module';
import { UomModule } from './uom/uom.module';
import { ReasonCodeModule } from './reason-codes/reason-code.module';
import { SettingsModule } from './settings/settings.module';
import { OrganizationModule } from './organization/organization.module';
import { ProductionModule } from './production/production.module';
import { PackingModule } from './packing/packing.module';
import { RejectScrapModule } from './reject-scrap/reject-scrap.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { DepartmentsModule } from './departments/departments.module';
import { MaterialRequisitionsModule } from './material-requisitions/material-requisitions.module';

@Module({
  imports: [
    AuthModule,
    UsersModule,
    RolesModule,
    DepartmentsModule,
    MaterialRequisitionsModule,
    MaterialModule,
    AssetModule,
    MaintenanceModule,
    DowntimeModule,
    NotificationsModule,
    TasksModule,
    PartnerModule,
    ProductModule,
    CostingModule,
    WorkInstructionModule,
    RecipeModule,
    EngineeringChangeModule,
    ProductionOrderModule,
    PlannedWorkOrderModule,
    MaterialPlanningModule,
    CapacityModule,
    DispatchModule,
    TerminalModule,
    QualityModule,
    MaintenanceRequestModule,
    PmModule,
    MwoModule,
    CalModule,
    HistoryModule,
    ReportsModule,
    DashboardsModule,
    RoutingModule,
    FloorPlanModule,
    BomModule,
    WorkOrdersModule,
    IpqcModule,
    OqcModule,
    UomModule,
    ReasonCodeModule,
    SettingsModule,
    // A. Foundation Management
    OrganizationModule,
    ProductionModule,
    PackingModule,
    RejectScrapModule,
  ],
  providers: [PrismaService],
})
export class AppModule {}
