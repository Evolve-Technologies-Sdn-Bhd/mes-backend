import { Controller, Get, Post, Patch, Delete, Body, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import {
  ClassificationService,
  CategoryDto,
  GroupDto,
  TypeDto,
} from './classification.service';
import {
  LookupImportService,
  LookupImportRequest,
  lookupGuide,
  lookupTemplate,
} from '../common/lookup-import.service';
import { sendWorkbook } from '../common/send-workbook';
import {
  MATERIAL_CATEGORY_SPEC,
  MATERIAL_GROUP_SPEC,
  MATERIAL_TYPE_SPEC,
} from './material-import.service';

// Material Master > Classification Setup. Three sibling lookups, each with the
// same code / name / status shape.
@Controller('materials/classification')
export class ClassificationController {
  constructor(
    private readonly service: ClassificationService,
    private readonly importService: LookupImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // One pair of routes per list, all driven by the same lookup importer.
  @Get('categories/import/columns') categoryColumns() {
    return lookupGuide(MATERIAL_CATEGORY_SPEC);
  }
  @Get('categories/import/template') categoryTemplate(@Res() res: Response) {
    sendWorkbook(res, lookupTemplate(MATERIAL_CATEGORY_SPEC), 'material-category-import-template.xlsx');
  }
  @Post('categories/import') categoryImport(@Body() b: LookupImportRequest) {
    return this.importService.run(MATERIAL_CATEGORY_SPEC, b);
  }

  @Get('groups/import/columns') groupColumns() {
    return lookupGuide(MATERIAL_GROUP_SPEC);
  }
  @Get('groups/import/template') groupTemplate(@Res() res: Response) {
    sendWorkbook(res, lookupTemplate(MATERIAL_GROUP_SPEC), 'material-group-import-template.xlsx');
  }
  @Post('groups/import') groupImport(@Body() b: LookupImportRequest) {
    return this.importService.run(MATERIAL_GROUP_SPEC, b);
  }

  @Get('types/import/columns') typeColumns() {
    return lookupGuide(MATERIAL_TYPE_SPEC);
  }
  @Get('types/import/template') typeTemplate(@Res() res: Response) {
    sendWorkbook(res, lookupTemplate(MATERIAL_TYPE_SPEC), 'material-type-import-template.xlsx');
  }
  @Post('types/import') typeImport(@Body() b: LookupImportRequest) {
    return this.importService.run(MATERIAL_TYPE_SPEC, b);
  }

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

  @Get('groups') groups() {
    return this.service.groups();
  }
  @Post('groups') createGroup(@Body() b: GroupDto) {
    return this.service.createGroup(b);
  }
  @Patch('groups/:id') updateGroup(@Param('id') id: string, @Body() b: GroupDto) {
    return this.service.updateGroup(+id, b);
  }
  @Delete('groups/:id') removeGroup(@Param('id') id: string) {
    return this.service.removeGroup(+id);
  }

  @Get('types') types() {
    return this.service.types();
  }
  @Post('types') createType(@Body() b: TypeDto) {
    return this.service.createType(b);
  }
  @Patch('types/:id') updateType(@Param('id') id: string, @Body() b: TypeDto) {
    return this.service.updateType(+id, b);
  }
  @Delete('types/:id') removeType(@Param('id') id: string) {
    return this.service.removeType(+id);
  }
}
