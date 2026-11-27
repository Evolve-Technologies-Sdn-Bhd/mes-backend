import { Module } from '@nestjs/common';
import { MaterialService } from './material.service';
import { MaterialController } from './material.controller';
import { ClassificationService } from './classification.service';
import { ClassificationController } from './classification.controller';
import { MaterialImportService } from './material-import.service';
import { LookupImportService } from '../common/lookup-import.service';
import { PrismaService } from '../prisma.service';

@Module({
  // ClassificationController is registered first so its
  // `materials/classification/...` routes are matched before the material
  // controller's `materials/:id`, which would otherwise swallow them.
  controllers: [ClassificationController, MaterialController],
  providers: [MaterialService, ClassificationService, MaterialImportService, LookupImportService, PrismaService],
})
export class MaterialModule {}
