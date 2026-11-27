import { Module } from '@nestjs/common';
import { UomService } from './uom.service';
import { UomImportService } from './uom-import.service';
import { UomController } from './uom.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [UomController],
  providers: [UomService, UomImportService, PrismaService],
})
export class UomModule {}
