import { Module } from '@nestjs/common';
import { BomService } from './bom.service';
import { BomController } from './bom.controller';
import { ProductBomService } from './product-bom.service';
import { ProductBomDetailService } from './product-bom-detail.service';
import { ProductBomImportService } from './product-bom-import.service';
import { ProductBomController } from './product-bom.controller';
import { PrismaService } from '../prisma.service';

// Two BOMs live here. `BomController` is the older work-order BOM; the
// `ProductBom*` set is the engineering Bill of Material under Product
// Engineering. They share nothing but the word.
@Module({
  controllers: [BomController, ProductBomController],
  providers: [
    BomService,
    ProductBomService,
    ProductBomDetailService,
    ProductBomImportService,
    PrismaService,
  ],
})
export class BomModule {}
