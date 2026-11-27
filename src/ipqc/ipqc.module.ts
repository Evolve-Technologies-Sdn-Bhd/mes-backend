import { Module } from '@nestjs/common';
import { IpqcService } from './ipqc.service';
import { IpqcController } from './ipqc.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [IpqcController],
  providers: [IpqcService, PrismaService],
})
export class IpqcModule {}
