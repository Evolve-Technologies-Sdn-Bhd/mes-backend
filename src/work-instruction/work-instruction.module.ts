import { Module } from '@nestjs/common';
import { WorkInstructionController } from './work-instruction.controller';
import { WorkInstructionService } from './work-instruction.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [WorkInstructionController],
  providers: [WorkInstructionService, PrismaService],
})
export class WorkInstructionModule {}
