import { Module } from '@nestjs/common';
import { MwoController } from './mwo.controller';
import { MwoService } from './mwo.service';
import { PrismaService } from '../prisma.service';
import { PmModule } from '../preventive-maintenance/pm.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [PmModule, NotificationsModule],
  controllers: [MwoController],
  providers: [MwoService, PrismaService],
  // Triage raises work orders from requests.
  exports: [MwoService],
})
export class MwoModule {}
