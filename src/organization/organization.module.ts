import { Module } from '@nestjs/common';
import { OrganizationService } from './organization.service';
import { OrganizationImportService } from './organization-import.service';
import { OrganizationController } from './organization.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [OrganizationController],
  providers: [OrganizationService, OrganizationImportService, PrismaService],
})
export class OrganizationModule {}
