import { Controller, Get, Post, Put, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { PlannedWorkOrderService } from './planned-work-order.service';
import { PlannedWorkOrderDetailService } from './planned-work-order-detail.service';

// Work Order, under Planning. Mounted at /api/planned-work-orders so it sits
// beside the older /api/work-orders the execution screens still read.
//
// Each tab reads its own flat list narrowed by `?workOrderId=`, and writes
// through its own endpoints — all declared before the `:id` routes.
@Controller('planned-work-orders')
export class PlannedWorkOrderController {
  constructor(
    private readonly service: PlannedWorkOrderService,
    private readonly detail: PlannedWorkOrderDetailService,
  ) {}

  @Get('next-number') async nextNumber() {
    return { workOrderNo: await this.service.nextNumber() };
  }

  // What the wizard's last two steps show, before anything is saved.
  @Post('preview') preview(@Body() b: any) {
    return this.service.preview(b);
  }

  // ── Per-tab reads ──────────────────────────────────────────
  @Get('operations') operations(@Query('workOrderId') w?: string) {
    return this.service.operations(w ? +w : undefined);
  }
  @Get('resources') resources(@Query('workOrderId') w?: string) {
    return this.service.resources(w ? +w : undefined);
  }
  @Get('assignments') assignments(@Query('workOrderId') w?: string) {
    return this.service.assignments(w ? +w : undefined);
  }
  @Get('materials') materials(@Query('workOrderId') w?: string) {
    return this.service.materials(w ? +w : undefined);
  }
  @Get('history') history(@Query('workOrderId') w?: string) {
    return this.service.history(w ? +w : undefined);
  }

  // ── Per-tab writes ─────────────────────────────────────────
  @Post('operations') createOperation(@Body() b: any) {
    return this.detail.createOperation(b);
  }
  @Patch('operations/:id') updateOperation(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateOperation(+id, b);
  }
  @Delete('operations/:id') removeOperation(@Param('id') id: string) {
    return this.detail.removeOperation(+id);
  }

  @Post('assignments') createAssignment(@Body() b: any) {
    return this.detail.createAssignment(b);
  }
  @Patch('assignments/:id') updateAssignment(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateAssignment(+id, b);
  }
  @Delete('assignments/:id') removeAssignment(@Param('id') id: string) {
    return this.detail.removeAssignment(+id);
  }

  // ── Work orders ────────────────────────────────────────────
  @Get()
  findAll(@Query('productionOrderId') po?: string) {
    return this.service.workOrders(po ? +po : undefined);
  }

  @Get(':id/validate')
  validate(@Param('id') id: string) {
    return this.service.validate(+id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.workOrder(+id);
  }

  @Post()
  create(@Body() body: any) {
    return this.service.create(body);
  }

  @Post(':id/status')
  changeStatus(@Param('id') id: string, @Body() body: any) {
    return this.service.changeStatus(+id, body.status, body.changedBy, body.reason);
  }

  @Post(':id/recheck-materials')
  recheckMaterials(@Param('id') id: string) {
    return this.service.recheckMaterials(+id);
  }

  // The whole assignment list for one work order, from the assignment dialog.
  @Put(':id/assignments')
  replaceAssignments(@Param('id') id: string, @Body() body: any) {
    return this.detail.replaceAssignments(+id, body.assignments);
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
