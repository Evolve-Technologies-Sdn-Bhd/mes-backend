import { Module } from '@nestjs/common';
import { ProductionOrderController } from './production-order.controller';
import { ProductionOrderService } from './production-order.service';
import { ProductionOrderDetailService } from './production-order-detail.service';
import { PrismaService } from '../prisma.service';
import { PlannedWorkOrderModule } from '../planned-work-order/planned-work-order.module';

@Module({
  imports: [PlannedWorkOrderModule],
  controllers: [ProductionOrderController],
  providers: [ProductionOrderService, ProductionOrderDetailService, PrismaService],
})
export class ProductionOrderModule {}
