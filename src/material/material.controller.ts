import { Controller, Get, Post, Patch, Delete, Body, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import { MaterialService } from './material.service';
import {
  MaterialImportService,
  MaterialImportRequest,
  MATERIAL_IMPORT_COLUMNS,
  MATERIAL_IMPORT_STEPS,
  MATERIAL_IMPORT_TIPS,
} from './material-import.service';
import { buildImportTemplate } from '../common/import-template';
import { sendWorkbook } from '../common/send-workbook';

@Controller('materials')
export class MaterialController {
  constructor(
    private readonly service: MaterialService,
    private readonly importService: MaterialImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // Declared before the single-material route so these are not swallowed by it.
  @Get('import/columns')
  importColumns() {
    return { columns: MATERIAL_IMPORT_COLUMNS, steps: MATERIAL_IMPORT_STEPS, tips: MATERIAL_IMPORT_TIPS };
  }

  @Get('import/template')
  template(@Res() res: Response) {
    sendWorkbook(
      res,
      buildImportTemplate({
        title: 'How to import materials',
        sheetName: 'Materials',
        columns: MATERIAL_IMPORT_COLUMNS,
        steps: MATERIAL_IMPORT_STEPS,
        tips: MATERIAL_IMPORT_TIPS,
      }),
      'material-import-template.xlsx',
    );
  }

  @Post('import')
  import(@Body() body: MaterialImportRequest) {
    return this.importService.run(body);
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
