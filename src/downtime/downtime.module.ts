import { Module } from '@nestjs/common';
import { DowntimeService } from './downtime.service';
import { PrismaService } from '../prisma.service';
import { DowntimeController } from './downtime.controller';

@Module({
  controllers: [DowntimeController],
  providers: [DowntimeService, PrismaService],
})
export class DowntimeModule {}
