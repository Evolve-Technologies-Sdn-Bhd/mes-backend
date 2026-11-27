import { Module } from '@nestjs/common';
import { MaterialRequisitionsService } from './material-requisitions.service';
import { MaterialRequisitionsController } from './material-requisitions.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [MaterialRequisitionsController],
  providers: [MaterialRequisitionsService, PrismaService],
  exports: [MaterialRequisitionsService],
})
export class MaterialRequisitionsModule {}
