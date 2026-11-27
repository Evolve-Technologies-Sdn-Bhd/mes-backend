import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { DispatchService } from './dispatch.service';
import { DispatchReadinessService } from './dispatch-readiness.service';

// Dispatching, under Planning. Each tab reads and writes its own list; all of
// those routes are declared before the `:id` ones.
@Controller('dispatch')
export class DispatchController {
  constructor(
    private readonly service: DispatchService,
    private readonly readiness: DispatchReadinessService,
  ) {}

  @Get('work-centers') workCenters() {
    return this.service.workCenters();
  }
  @Get('manual-options') manualOptions(@Query('productionOrderId') po: string) {
    return this.service.manualOptions(+po);
  }

  // ── Items ──────────────────────────────────────────────────
  @Get('items') items(@Query('listId') l?: string, @Query('group') g?: string) {
    return this.service.items(l ? +l : undefined, g);
  }
  @Post('items/:id/recheck-material') recheckMaterial(@Param('id') id: string, @Body() b: any) {
    return this.service.recheckMaterial(+id, b?.changedBy);
  }
  @Patch('items/:id') updateItem(@Param('id') id: string, @Body() b: any) {
    return this.service.updateItem(+id, b);
  }
  @Delete('items/:id') removeItem(@Param('id') id: string, @Body() b: any) {
    return this.service.move(+id, 'CANCELLED', b?.changedBy, 'Removed from the dispatch list');
  }
  @Post('items/:id/check') checkItem(@Param('id') id: string, @Body() b: any) {
    return this.service.checkItem(+id, b?.changedBy);
  }
  @Post('items/:id/status') move(@Param('id') id: string, @Body() b: any) {
    return this.service.move(+id, b.status, b.changedBy, b.reason);
  }
  @Get('items/:id/reassign-preview') reassignPreview(@Param('id') id: string, @Query('workCenterId') wc: string, @Query('equipmentId') eq?: string) {
    return this.service.reassignPreview(+id, +wc, eq ? +eq : undefined);
  }
  @Post('items/:id/reassign') reassign(@Param('id') id: string, @Body() b: any) {
    return this.service.reassign(+id, b);
  }
  @Post('release') release(@Body() b: any) {
    return this.service.release(b);
  }

  // ── Readiness ──────────────────────────────────────────────
  @Get('checks') checks() {
    return this.service.checks();
  }
  @Post('check-all') checkAll(@Body() b: any) {
    return this.service.checkAll(b?.changedBy);
  }
  @Get('material-check') materialCheck() {
    return this.readiness.materialView();
  }
  @Get('resource-check') resourceCheck() {
    return this.readiness.resourceView();
  }
  @Get('quality-check') qualityCheck() {
    return this.readiness.qualityView();
  }

  // ── Quality holds ──────────────────────────────────────────
  @Get('holds') holds() {
    return this.service.holds();
  }
  @Post('holds') createHold(@Body() b: any) {
    return this.service.createHold(b);
  }
  @Post('holds/:id/clear') clearHold(@Param('id') id: string, @Body() b: any) {
    return this.service.clearHold(+id, b?.changedBy);
  }
  @Delete('holds/:id') removeHold(@Param('id') id: string) {
    return this.service.removeHold(+id);
  }

  // ── Reassignment, exceptions, history ──────────────────────
  @Get('reassignments') reassignments() {
    return this.service.reassignments();
  }
  @Get('exceptions') exceptions() {
    return this.service.exceptions();
  }
  @Post('exceptions/:id/resolve') resolve(@Param('id') id: string, @Body() b: any) {
    return this.service.resolve(+id, b);
  }
  @Get('history') history() {
    return this.service.history();
  }

  // ── Lists ──────────────────────────────────────────────────
  @Get('lists') lists() {
    return this.service.lists();
  }
  @Post('lists') createList(@Body() b: any) {
    return this.service.createList(b);
  }
  @Post('lists/:id/check') checkList(@Param('id') id: string, @Body() b: any) {
    return this.service.checkList(+id, b?.changedBy);
  }
  @Post('lists/:id/cancel') cancelList(@Param('id') id: string, @Body() b: any) {
    return this.service.cancelList(+id, b?.changedBy);
  }
  @Delete('lists/:id') removeList(@Param('id') id: string) {
    return this.service.removeList(+id);
  }
}
