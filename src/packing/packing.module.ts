import { Module } from '@nestjs/common';
import { PackingService } from './packing.service';
import { PackingController } from './packing.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [PackingController],
  providers: [PackingService, PrismaService],
})
export class PackingModule {}
