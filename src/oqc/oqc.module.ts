import { Module } from '@nestjs/common';
import { OqcService } from './oqc.service';
import { OqcController } from './oqc.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [OqcController],
  providers: [OqcService, PrismaService],
})
export class OqcModule {}
