import { Module } from '@nestjs/common';
import { CalController } from './cal.controller';
import { CalService } from './cal.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [CalController],
  providers: [CalService, PrismaService],
  exports: [CalService],
})
export class CalModule {}
