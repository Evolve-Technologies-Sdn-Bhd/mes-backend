import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ProductBomService } from './product-bom.service';
import { ProductBomDetailService } from './product-bom-detail.service';
import { ProductBomImportService, type ImportRequest } from './product-bom-import.service';
import { sendWorkbook } from '../common/send-workbook';

// The engineering Bill of Material. Mounted at /api/product-bom so it does not
// collide with the older /api/bom, which belongs to work orders.
//
// Each tab reads its own flat list narrowed by `?bomId=`, and writes through
// its own endpoints. Every one of those is declared before the `:id` routes so
// a path like `components/12` is never read as a BOM id.
@Controller('product-bom')
export class ProductBomController {
  constructor(
    private readonly service: ProductBomService,
    private readonly detail: ProductBomDetailService,
    private readonly importer: ProductBomImportService,
  ) {}

  // ── Import ─────────────────────────────────────────────────
  // The columns a file may carry, plus the tutorial text. Served rather than
  // duplicated in the frontend so the dialog's Instructions tab cannot drift
  // from what the importer actually accepts.
  @Get('import/columns') importColumns() {
    return this.importer.columns();
  }

  // The template workbook: an Instructions sheet and a BOM sheet. A real .xlsx
  // rather than a CSV because a CSV cannot carry a second sheet, and the
  // tutorial belongs in the file the person is filling in.
  @Get('import/template') importTemplate(@Res() res: Response) {
    sendWorkbook(res, this.importer.template(), 'bom-list-import-template.xlsx');
  }

  // `commit: false` validates and reports without writing — that is what the
  // preview table shows. `commit: true` writes the same rows.
  @Post('import') import(@Body() body: ImportRequest) {
    return this.importer.run(body);
  }

  // ── Per-tab reads ──────────────────────────────────────────
  @Get('components') components(@Query('bomId') b?: string, @Query('revisionId') r?: string) {
    return this.service.components(b ? +b : undefined, r ? +r : undefined);
  }
  @Get('revisions') revisions(@Query('bomId') b?: string) {
    return this.service.revisions(b ? +b : undefined);
  }
  @Get('alternatives') alternatives(@Query('bomId') b?: string) {
    return this.service.alternatives(b ? +b : undefined);
  }
  @Get('substitutes') substitutes(@Query('bomId') b?: string) {
    return this.service.substitutes(b ? +b : undefined);
  }
  @Get('scraps') scraps(@Query('bomId') b?: string) {
    return this.service.scraps(b ? +b : undefined);
  }
  @Get('effectivities') effectivities(@Query('bomId') b?: string) {
    return this.service.effectivities(b ? +b : undefined);
  }
  @Get('recoveries') recoveries(@Query('bomId') b?: string) {
    return this.service.recoveries(b ? +b : undefined);
  }
  @Get('history') history(@Query('bomId') b?: string) {
    return this.service.history(b ? +b : undefined);
  }

  // Which BOMs consume a part. Declared here rather than under the part's own
  // module because it reads this module's rows.
  @Get('where-used') whereUsed(
    @Query('materialId') m?: string,
    @Query('productId') p?: string,
  ) {
    return this.service.whereUsed(m ? +m : undefined, p ? +p : undefined);
  }

  // ── Per-tab writes ─────────────────────────────────────────
  @Post('components') createComponent(@Body() b: any) {
    return this.detail.createComponent(b);
  }
  @Patch('components/:id') updateComponent(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateComponent(+id, b);
  }
  @Delete('components/:id') removeComponent(@Param('id') id: string) {
    return this.detail.removeComponent(+id);
  }

  @Post('scraps') createScrap(@Body() b: any) {
    return this.detail.createScrap(b);
  }
  @Patch('scraps/:id') updateScrap(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateScrap(+id, b);
  }
  @Delete('scraps/:id') removeScrap(@Param('id') id: string) {
    return this.detail.removeScrap(+id);
  }

  @Post('effectivities') createEffectivity(@Body() b: any) {
    return this.detail.createEffectivity(b);
  }
  @Patch('effectivities/:id') updateEffectivity(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateEffectivity(+id, b);
  }
  @Delete('effectivities/:id') removeEffectivity(@Param('id') id: string) {
    return this.detail.removeEffectivity(+id);
  }

  @Post('substitutes') createSubstitute(@Body() b: any) {
    return this.detail.createSubstitute(b);
  }
  @Patch('substitutes/:id') updateSubstitute(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateSubstitute(+id, b);
  }
  @Delete('substitutes/:id') removeSubstitute(@Param('id') id: string) {
    return this.detail.removeSubstitute(+id);
  }

  @Post('alternatives') createAlternative(@Body() b: any) {
    return this.detail.createAlternative(b);
  }
  @Patch('alternatives/:id') updateAlternative(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateAlternative(+id, b);
  }
  @Delete('alternatives/:id') removeAlternative(@Param('id') id: string) {
    return this.detail.removeAlternative(+id);
  }

  @Post('recoveries') createRecovery(@Body() b: any) {
    return this.detail.createRecovery(b);
  }
  @Patch('recoveries/:id') updateRecovery(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateRecovery(+id, b);
  }
  @Delete('recoveries/:id') removeRecovery(@Param('id') id: string) {
    return this.detail.removeRecovery(+id);
  }

  @Post('revisions') createRevision(@Body() b: any) {
    return this.detail.createRevision(b);
  }
  @Patch('revisions/:id') updateRevision(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateRevision(+id, b);
  }
  @Delete('revisions/:id') removeRevision(@Param('id') id: string) {
    return this.detail.removeRevision(+id);
  }

  // ── The BOM itself ─────────────────────────────────────────
  @Get()
  findAll() {
    return this.service.findAll();
  }

  // Declared before `:id` so "tree" and "cost" are not read as BOM ids.
  @Get(':id/tree')
  tree(@Param('id') id: string) {
    return this.service.tree(+id);
  }

  @Get(':id/cost')
  cost(@Param('id') id: string) {
    return this.service.costSummary(+id);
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
