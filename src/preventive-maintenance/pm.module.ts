import { Module } from '@nestjs/common';
import { PmController } from './pm.controller';
import { PmService } from './pm.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [PmController],
  providers: [PmService, PrismaService],
  exports: [PmService],
})
export class PmModule {}
