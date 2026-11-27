import { Module } from '@nestjs/common';
import { ProductService } from './product.service';
import { ProductClassificationService } from './product-classification.service';
import { ProductController, ProductClassificationController } from './product.controller';
import { ProductImportService } from './product-import.service';
import { ProductManagementService } from './product-management.service';
import { ProductManagementDetailService } from './product-management-detail.service';
import { ProductManagementController } from './product-management.controller';
import { LookupImportService } from '../common/lookup-import.service';
import { PrismaService } from '../prisma.service';

@Module({
  // ProductClassificationController is registered first so its
  // `products/classification/...` routes are matched before the product
  // controller's `products/:id`, which would otherwise swallow them.
  // ProductManagementController is mounted on its own path, so its position
  // here does not matter; the other two are ordered so
  // `products/classification/...` is matched before `products/:id`.
  controllers: [ProductClassificationController, ProductController, ProductManagementController],
  providers: [
    ProductService,
    ProductClassificationService,
    ProductImportService,
    ProductManagementService,
    ProductManagementDetailService,
    LookupImportService,
    PrismaService,
  ],
})
export class ProductModule {}
