import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import {
  UomService,
  UomCategoryDto,
  UnitDto,
  ConversionDto,
  AssignmentDto,
} from './uom.service';
import {
  UomImportService,
  UomImportRequest,
  UOM_IMPORT_COLUMNS,
  UOM_IMPORT_STEPS,
  UOM_IMPORT_TIPS,
} from './uom-import.service';
import { buildImportTemplate } from '../common/import-template';
import { UomConversionScope } from '@prisma/client';

@Controller('uom')
export class UomController {
  constructor(
    private readonly service: UomService,
    private readonly importService: UomImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // Registered before the unit routes so nothing here is swallowed by the
  // `units/:id` pattern below.
  @Get('units/import/columns')
  importColumns() {
    return { columns: UOM_IMPORT_COLUMNS, steps: UOM_IMPORT_STEPS, tips: UOM_IMPORT_TIPS };
  }

  @Get('units/import/template')
  template(@Res() res: Response) {
    const buffer = buildImportTemplate({
      title: 'How to import units of measurement',
      sheetName: 'Units',
      columns: UOM_IMPORT_COLUMNS,
      steps: UOM_IMPORT_STEPS,
      tips: UOM_IMPORT_TIPS,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="uom-import-template.xlsx"');
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }

  @Post('units/import')
  import(@Body() body: UomImportRequest) {
    return this.importService.run(body);
  }

  // ── Categories ─────────────────────────────────────────────
  @Get('categories')
  categories() {
    return this.service.categories();
  }

  @Post('categories')
  createCategory(@Body() body: UomCategoryDto) {
    return this.service.createCategory(body);
  }

  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body() body: UomCategoryDto) {
    return this.service.updateCategory(+id, body);
  }

  @Delete('categories/:id')
  removeCategory(@Param('id') id: string) {
    return this.service.removeCategory(+id);
  }

  // ── Units ──────────────────────────────────────────────────
  @Get('units')
  findAllUnits() {
    return this.service.findAllUnits();
  }

  @Get('units/:id')
  findOneUnit(@Param('id') id: string) {
    return this.service.findOneUnit(+id);
  }

  @Post('units')
  createUnit(@Body() body: UnitDto) {
    return this.service.createUnit(body);
  }

  @Patch('units/:id')
  updateUnit(@Param('id') id: string, @Body() body: UnitDto) {
    return this.service.updateUnit(+id, body);
  }

  @Delete('units/:id')
  removeUnit(@Param('id') id: string) {
    return this.service.removeUnit(+id);
  }

  // ── Conversions ────────────────────────────────────────────
  @Get('conversions')
  findAllConversions() {
    return this.service.findAllConversions();
  }

  @Post('conversions')
  createConversion(@Body() body: ConversionDto) {
    return this.service.createConversion(body);
  }

  @Patch('conversions/:id')
  updateConversion(@Param('id') id: string, @Body() body: ConversionDto) {
    return this.service.updateConversion(+id, body);
  }

  @Delete('conversions/:id')
  removeConversion(@Param('id') id: string) {
    return this.service.removeConversion(+id);
  }

  // ── Assignments ────────────────────────────────────────────
  @Get('assignments')
  findAllAssignments(@Query('entityType') entityType?: string) {
    return this.service.findAllAssignments(entityType);
  }

  @Post('assignments')
  createAssignment(@Body() body: AssignmentDto) {
    return this.service.createAssignment(body);
  }

  @Patch('assignments/:id')
  updateAssignment(@Param('id') id: string, @Body() body: AssignmentDto) {
    return this.service.updateAssignment(+id, body);
  }

  @Delete('assignments/:id')
  removeAssignment(@Param('id') id: string) {
    return this.service.removeAssignment(+id);
  }

  // ── Convert ────────────────────────────────────────────────
  @Get('convert')
  convert(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('value') value: string,
    @Query('scope') scope?: UomConversionScope,
  ) {
    return this.service.convert(from, to, parseFloat(value), scope);
  }
}
