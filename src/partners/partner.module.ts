import { Module } from '@nestjs/common';
import { PartnerController } from './partner.controller';
import { PartnerService } from './partner.service';
import { PartnerImportService } from './partner-import.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [PartnerController],
  providers: [PartnerService, PartnerImportService, PrismaService],
})
export class PartnerModule {}
