import { Module } from '@nestjs/common';
import { ReasonCodeService } from './reason-code.service';
import { ReasonCodeController } from './reason-code.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [ReasonCodeController],
  providers: [ReasonCodeService, PrismaService],
})
export class ReasonCodeModule {}
