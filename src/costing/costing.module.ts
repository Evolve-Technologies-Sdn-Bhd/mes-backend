import { Module } from '@nestjs/common';
import { CostingController } from './costing.controller';
import { CostingService } from './costing.service';
import { PricingService } from './pricing.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [CostingController],
  providers: [CostingService, PricingService, PrismaService],
})
export class CostingModule {}
