import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ProductManagementService } from './product-management.service';
import { ProductManagementDetailService } from './product-management-detail.service';

// Product Management. Mounted at /api/product-management so it sits beside the
// Product Master at /api/products rather than inside it — this is the
// engineering definition of a product, not the product record itself.
//
// Each tab reads its own flat list narrowed by `?revisionId=`, and writes
// through its own endpoints. All of those are declared before the `:id` routes
// so a path like `drawings/12` is never read as a revision id.
@Controller('product-management')
export class ProductManagementController {
  constructor(
    private readonly service: ProductManagementService,
    private readonly detail: ProductManagementDetailService,
  ) {}

  // ── Per-tab reads ──────────────────────────────────────────
  @Get('configurations') configurations(@Query('revisionId') r?: string) {
    return this.service.configurations(r ? +r : undefined);
  }
  @Get('drawings') drawings(@Query('revisionId') r?: string) {
    return this.service.drawings(r ? +r : undefined);
  }
  @Get('effectivities') effectivities(@Query('revisionId') r?: string) {
    return this.service.effectivities(r ? +r : undefined);
  }
  @Get('approvals') approvals(@Query('revisionId') r?: string) {
    return this.service.approvals(r ? +r : undefined);
  }
  @Get('history') history(@Query('revisionId') r?: string) {
    return this.service.history(r ? +r : undefined);
  }

  // ── Per-tab writes ─────────────────────────────────────────
  @Post('configurations') createConfiguration(@Body() b: any) {
    return this.detail.createConfiguration(b);
  }
  @Patch('configurations/:id') updateConfiguration(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateConfiguration(+id, b);
  }
  @Delete('configurations/:id') removeConfiguration(@Param('id') id: string) {
    return this.detail.removeConfiguration(+id);
  }

  @Post('drawings') createDrawing(@Body() b: any) {
    return this.detail.createDrawing(b);
  }
  @Patch('drawings/:id') updateDrawing(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateDrawing(+id, b);
  }
  @Delete('drawings/:id') removeDrawing(@Param('id') id: string) {
    return this.detail.removeDrawing(+id);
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

  @Post('approvals') createApproval(@Body() b: any) {
    return this.detail.createApproval(b);
  }
  @Patch('approvals/:id') updateApproval(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateApproval(+id, b);
  }
  @Delete('approvals/:id') removeApproval(@Param('id') id: string) {
    return this.detail.removeApproval(+id);
  }

  // ── Revisions ──────────────────────────────────────────────
  @Get()
  findAll() {
    return this.service.revisions();
  }

  // Declared before `:id` so these words are not read as revision ids.
  // The release checklist, so the form can show it before anyone presses
  // Release rather than only reporting failure afterwards.
  @Get(':id/validate')
  validate(@Param('id') id: string) {
    return this.service.validate(+id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.revision(+id);
  }

  @Post()
  create(@Body() body: any) {
    return this.service.create(body);
  }

  // The row menu's Submit for Review / Release / Suspend / Mark Obsolete all
  // come through here, so every status change goes past the same gate and
  // lands in the status history.
  @Post(':id/status')
  changeStatus(@Param('id') id: string, @Body() body: any) {
    return this.service.changeStatus(+id, body.status, body.changedBy, body.remarks);
  }

  @Post(':id/clone')
  clone(@Param('id') id: string, @Body() body: any) {
    return this.service.clone(+id, body.revisionNo, body.createdBy);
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
