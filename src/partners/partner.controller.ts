import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { PartnerService, PartnerDto, CategoryDto } from './partner.service';
import {
  PartnerImportService,
  PartnerImportRequest,
  PARTNER_IMPORT_COLUMNS,
  PARTNER_IMPORT_STEPS,
  PARTNER_IMPORT_TIPS,
} from './partner-import.service';
import { buildImportTemplate } from '../common/import-template';
import { PartnerClassType } from "@prisma/client";

@Controller('partners')
export class PartnerController {
  constructor(
    private readonly service: PartnerService,
    private readonly importService: PartnerImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // Declared before the single-partner route so these are not swallowed by it.
  @Get('import/columns')
  importColumns() {
    return { columns: PARTNER_IMPORT_COLUMNS, steps: PARTNER_IMPORT_STEPS, tips: PARTNER_IMPORT_TIPS };
  }

  @Get('import/template')
  template(@Res() res: Response) {
    const buffer = buildImportTemplate({
      title: 'How to import business partners',
      sheetName: 'Partners',
      columns: PARTNER_IMPORT_COLUMNS,
      steps: PARTNER_IMPORT_STEPS,
      tips: PARTNER_IMPORT_TIPS,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="business-partner-import-template.xlsx"');
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }

  @Post('import')
  import(@Body() body: PartnerImportRequest) {
    return this.importService.run(body);
  }

  // Categories are declared before the `:id` route so `/partners/categories`
  // is not swallowed by the single-partner route.
  @Get('categories') categories() {
    return this.service.categories();
  }
  @Post('categories') createCategory(@Body() b: CategoryDto) {
    return this.service.createCategory(b);
  }
  @Patch('categories/:id') updateCategory(@Param('id') id: string, @Body() b: CategoryDto) {
    return this.service.updateCategory(+id, b);
  }
  @Delete('categories/:id') removeCategory(@Param('id') id: string) {
    return this.service.removeCategory(+id);
  }

  // `?partnerClass=Supplier` drives the class tabs. A partner holding several
  // classes appears under each of them.
  @Get()
  findAll(@Query("partnerClass") partnerClass?: PartnerClassType) {
    return this.service.findAll(partnerClass);
  }

  @Get(':id') findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }
  @Post() create(@Body() b: PartnerDto) {
    return this.service.create(b);
  }
  @Patch(':id') update(@Param('id') id: string, @Body() b: PartnerDto) {
    return this.service.update(+id, b);
  }
  @Delete(':id') remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
