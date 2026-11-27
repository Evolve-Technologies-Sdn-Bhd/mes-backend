import { Controller, Get, Post, Patch, Delete, Body, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import {
  OrganizationService,
  UnitTypeDto,
  OrganizationUnitDto,
} from './organization.service';
import {
  OrganizationImportService,
  OrgImportRequest,
  ORG_IMPORT_COLUMNS,
  ORG_IMPORT_STEPS,
  ORG_IMPORT_TIPS,
} from './organization-import.service';
import { buildImportTemplate } from '../common/import-template';

@Controller('organization')
export class OrganizationController {
  constructor(
    private readonly service: OrganizationService,
    private readonly importService: OrganizationImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // Registered before the unit routes so nothing here is swallowed by the
  // units/:id pattern below.
  @Get('units/import/columns')
  importColumns() {
    return { columns: ORG_IMPORT_COLUMNS, steps: ORG_IMPORT_STEPS, tips: ORG_IMPORT_TIPS };
  }

  @Get('units/import/template')
  template(@Res() res: Response) {
    const buffer = buildImportTemplate({
      title: 'How to import the organization structure',
      sheetName: 'Units',
      columns: ORG_IMPORT_COLUMNS,
      steps: ORG_IMPORT_STEPS,
      tips: ORG_IMPORT_TIPS,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="organization-import-template.xlsx"');
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }

  @Post('units/import')
  import(@Body() body: OrgImportRequest) {
    return this.importService.run(body);
  }

  // The whole hierarchy, nested — drives the "List of Organization Structure" tab.
  @Get('tree')
  tree() {
    return this.service.tree();
  }

  // ── Unit types (the base) ──────────────────────────────────
  @Get('unit-types') unitTypes() {
    return this.service.unitTypes();
  }
  @Post('unit-types') createUnitType(@Body() b: UnitTypeDto) {
    return this.service.createUnitType(b);
  }
  @Patch('unit-types/:id') updateUnitType(@Param('id') id: string, @Body() b: UnitTypeDto) {
    return this.service.updateUnitType(+id, b);
  }
  @Delete('unit-types/:id') removeUnitType(@Param('id') id: string) {
    return this.service.removeUnitType(+id);
  }

  // ── Unit directory ─────────────────────────────────────────
  @Get("units") units() {
    return this.service.units();
  }
  @Get("units/:id") unit(@Param("id") id: string) {
    return this.service.unit(+id);
  }
  @Post('units') createUnit(@Body() b: OrganizationUnitDto) {
    return this.service.createUnit(b);
  }
  @Patch('units/:id') updateUnit(@Param('id') id: string, @Body() b: OrganizationUnitDto) {
    return this.service.updateUnit(+id, b);
  }
  @Delete('units/:id') removeUnit(@Param('id') id: string) {
    return this.service.removeUnit(+id);
  }
}
