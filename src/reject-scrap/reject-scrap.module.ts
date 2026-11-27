import { Module } from '@nestjs/common';
import { RejectScrapService } from './reject-scrap.service';
import { RejectsController, ScrapsController } from './reject-scrap.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [RejectsController, ScrapsController],
  providers: [RejectScrapService, PrismaService],
})
export class RejectScrapModule {}
