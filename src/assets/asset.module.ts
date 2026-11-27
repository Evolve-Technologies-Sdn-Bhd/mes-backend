import { Module } from '@nestjs/common';
import { AssetController } from './asset.controller';
import { AssetService } from './asset.service';
import { AssetImportService } from './asset-import.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [AssetController],
  providers: [AssetService, AssetImportService, PrismaService],
})
export class AssetModule {}
