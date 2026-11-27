import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { AssetService, EquipmentDto } from './asset.service';
import {
  AssetImportService,
  ImportRequest,
  IMPORT_COLUMNS,
  IMPORT_STEPS,
  IMPORT_TIPS,
} from './asset-import.service';
import { buildAssetTemplate } from './asset-template';
import { AssetType } from '@prisma/client';

@Controller('assets')
export class AssetController {
  constructor(
    private readonly service: AssetService,
    private readonly importService: AssetImportService,
  ) {}

  // `?assetType=Machine` narrows the List view to one kind.
  @Get()
  findAll(@Query('assetType') assetType?: AssetType) {
    return this.service.findAll(assetType);
  }

  // Nested, for the Hierarchy view.
  @Get('tree')
  tree() {
    return this.service.tree();
  }

  // The columns an import file may carry, plus the tutorial text. Served rather
  // than duplicated in the frontend so the dialog's Instructions tab cannot
  // drift from what the importer actually accepts.
  @Get('import/columns')
  importColumns() {
    return { columns: IMPORT_COLUMNS, steps: IMPORT_STEPS, tips: IMPORT_TIPS };
  }

  // The template workbook: an Instructions sheet and an Equipment sheet. A real
  // .xlsx rather than a CSV because a CSV cannot carry a second sheet, and the
  // tutorial belongs in the file the person is filling in.
  @Get('import/template')
  template(@Res() res: Response) {
    const buffer = buildAssetTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="equipment-import-template.xlsx"');
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }

  // `commit: false` validates and reports without writing — that is what the
  // preview table shows. `commit: true` writes the same rows in one transaction.
  @Post('import')
  import(@Body() body: ImportRequest) {
    return this.importService.run(body);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: EquipmentDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: EquipmentDto) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
