import { Module } from '@nestjs/common';
import { EngineeringChangeController } from './engineering-change.controller';
import { EngineeringChangeService } from './engineering-change.service';
import { EngineeringChangeDetailService } from './engineering-change-detail.service';
import { EngineeringChangeCatalogService } from './engineering-change-catalog.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [EngineeringChangeController],
  providers: [
    EngineeringChangeService,
    EngineeringChangeDetailService,
    EngineeringChangeCatalogService,
    PrismaService,
  ],
})
export class EngineeringChangeModule {}
