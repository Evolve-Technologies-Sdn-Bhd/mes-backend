import { Controller, Get, Post, Patch, Delete, Body, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import { ProductService } from './product.service';
import {
  ProductClassificationService,
  ProductCategoryDto,
  ProductGroupDto,
  ProductFamilyDto,
  ProductAttributeDto,
} from './product-classification.service';
import {
  ProductImportService,
  ProductImportRequest,
  PRODUCT_IMPORT_COLUMNS,
  PRODUCT_IMPORT_STEPS,
  PRODUCT_IMPORT_TIPS,
  PRODUCT_CATEGORY_SPEC,
  PRODUCT_GROUP_SPEC,
  PRODUCT_FAMILY_SPEC,
  PRODUCT_ATTRIBUTE_SPEC,
} from './product-import.service';
import {
  LookupImportService,
  LookupImportRequest,
  lookupGuide,
  lookupTemplate,
} from '../common/lookup-import.service';
import { buildImportTemplate } from '../common/import-template';
import { sendWorkbook } from '../common/send-workbook';

// Product Master > Product Classification and Product Attributes. Registered
// before ProductController so these routes are matched ahead of `products/:id`,
// which would otherwise swallow them.
@Controller('products/classification')
export class ProductClassificationController {
  constructor(
    private readonly service: ProductClassificationService,
    private readonly importService: LookupImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // One pair of routes per list, all driven by the same lookup importer.
  @Get('categories/import/columns') categoryColumns() {
    return lookupGuide(PRODUCT_CATEGORY_SPEC);
  }
  @Get('categories/import/template') categoryTemplate(@Res() res: Response) {
    sendWorkbook(res, lookupTemplate(PRODUCT_CATEGORY_SPEC), 'product-category-import-template.xlsx');
  }
  @Post('categories/import') categoryImport(@Body() b: LookupImportRequest) {
    return this.importService.run(PRODUCT_CATEGORY_SPEC, b);
  }

  @Get('groups/import/columns') groupColumns() {
    return lookupGuide(PRODUCT_GROUP_SPEC);
  }
  @Get('groups/import/template') groupTemplate(@Res() res: Response) {
    sendWorkbook(res, lookupTemplate(PRODUCT_GROUP_SPEC), 'product-group-import-template.xlsx');
  }
  @Post('groups/import') groupImport(@Body() b: LookupImportRequest) {
    return this.importService.run(PRODUCT_GROUP_SPEC, b);
  }

  @Get('families/import/columns') familyColumns() {
    return lookupGuide(PRODUCT_FAMILY_SPEC);
  }
  @Get('families/import/template') familyTemplate(@Res() res: Response) {
    sendWorkbook(res, lookupTemplate(PRODUCT_FAMILY_SPEC), 'product-family-import-template.xlsx');
  }
  @Post('families/import') familyImport(@Body() b: LookupImportRequest) {
    return this.importService.run(PRODUCT_FAMILY_SPEC, b);
  }

  @Get('attributes/import/columns') attributeColumns() {
    return lookupGuide(PRODUCT_ATTRIBUTE_SPEC);
  }
  @Get('attributes/import/template') attributeTemplate(@Res() res: Response) {
    sendWorkbook(res, lookupTemplate(PRODUCT_ATTRIBUTE_SPEC), 'product-attribute-import-template.xlsx');
  }
  @Post('attributes/import') attributeImport(@Body() b: LookupImportRequest) {
    return this.importService.run(PRODUCT_ATTRIBUTE_SPEC, b);
  }

  @Get('categories') categories() {
    return this.service.categories();
  }
  @Post('categories') createCategory(@Body() b: ProductCategoryDto) {
    return this.service.createCategory(b);
  }
  @Patch('categories/:id') updateCategory(@Param('id') id: string, @Body() b: ProductCategoryDto) {
    return this.service.updateCategory(+id, b);
  }
  @Delete('categories/:id') removeCategory(@Param('id') id: string) {
    return this.service.removeCategory(+id);
  }

  @Get('groups') groups() {
    return this.service.groups();
  }
  @Post('groups') createGroup(@Body() b: ProductGroupDto) {
    return this.service.createGroup(b);
  }
  @Patch('groups/:id') updateGroup(@Param('id') id: string, @Body() b: ProductGroupDto) {
    return this.service.updateGroup(+id, b);
  }
  @Delete('groups/:id') removeGroup(@Param('id') id: string) {
    return this.service.removeGroup(+id);
  }

  @Get('families') families() {
    return this.service.families();
  }
  @Post('families') createFamily(@Body() b: ProductFamilyDto) {
    return this.service.createFamily(b);
  }
  @Patch('families/:id') updateFamily(@Param('id') id: string, @Body() b: ProductFamilyDto) {
    return this.service.updateFamily(+id, b);
  }
  @Delete('families/:id') removeFamily(@Param('id') id: string) {
    return this.service.removeFamily(+id);
  }

  @Get('attributes') attributes() {
    return this.service.attributes();
  }
  @Post('attributes') createAttribute(@Body() b: ProductAttributeDto) {
    return this.service.createAttribute(b);
  }
  @Patch('attributes/:id') updateAttribute(@Param('id') id: string, @Body() b: ProductAttributeDto) {
    return this.service.updateAttribute(+id, b);
  }
  @Delete('attributes/:id') removeAttribute(@Param('id') id: string) {
    return this.service.removeAttribute(+id);
  }
}

@Controller('products')
export class ProductController {
  constructor(
    private readonly service: ProductService,
    private readonly importService: ProductImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // Declared before the single-product route so these are not swallowed by it.
  @Get('import/columns')
  importColumns() {
    return { columns: PRODUCT_IMPORT_COLUMNS, steps: PRODUCT_IMPORT_STEPS, tips: PRODUCT_IMPORT_TIPS };
  }

  @Get('import/template')
  template(@Res() res: Response) {
    sendWorkbook(
      res,
      buildImportTemplate({
        title: 'How to import products',
        sheetName: 'Products',
        columns: PRODUCT_IMPORT_COLUMNS,
        steps: PRODUCT_IMPORT_STEPS,
        tips: PRODUCT_IMPORT_TIPS,
      }),
      'product-import-template.xlsx',
    );
  }

  @Post('import')
  import(@Body() body: ProductImportRequest) {
    return this.importService.run(body);
  }

  // Declared before `:id` so "variants" is not read as a product id.
  @Get('variants')
  variants() {
    return this.service.variants();
  }

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: any) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: any) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
