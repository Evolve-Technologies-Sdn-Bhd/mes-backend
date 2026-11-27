import { Module } from '@nestjs/common';
import { RoutingController } from './routing.controller';
import { RoutingService } from './routing.service';
import { RoutingDetailService } from './routing-detail.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [RoutingController],
  providers: [RoutingService, RoutingDetailService, PrismaService],
})
export class RoutingModule {}
