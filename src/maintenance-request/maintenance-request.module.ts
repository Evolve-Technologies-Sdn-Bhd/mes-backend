import { Module } from '@nestjs/common';
import { MaintenanceRequestController } from './maintenance-request.controller';
import { MaintenanceRequestService } from './maintenance-request.service';
import { PrismaService } from '../prisma.service';
import { MwoModule } from '../maintenance-work-order/mwo.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [MwoModule, NotificationsModule],
  controllers: [MaintenanceRequestController],
  providers: [MaintenanceRequestService, PrismaService],
  // The terminal raises requests from the floor.
  exports: [MaintenanceRequestService],
})
export class MaintenanceRequestModule {}
