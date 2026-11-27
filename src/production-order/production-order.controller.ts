import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ProductionOrderService } from './production-order.service';
import { ProductionOrderDetailService } from './production-order-detail.service';

// Production Order, under Planning.
//
// Each tab reads its own flat list narrowed by `?orderId=`, and writes through
// its own endpoints. All of those are declared before the `:id` routes so a
// path like `splits/12` is never read as an order id.
@Controller('production-orders')
export class ProductionOrderController {
  constructor(
    private readonly service: ProductionOrderService,
    private readonly detail: ProductionOrderDetailService,
  ) {}

  @Get('next-numbers') nextNumbers() {
    return this.service.nextNumbers();
  }

  // ── Per-tab reads ──────────────────────────────────────────
  @Get('locations') locations(@Query('orderId') o?: string) {
    return this.service.locations(o ? +o : undefined);
  }
  @Get('sources') sources(@Query('orderId') o?: string) {
    return this.service.sources(o ? +o : undefined);
  }
  @Get('dependencies') dependencies(@Query('orderId') o?: string) {
    return this.service.dependencies(o ? +o : undefined);
  }
  @Get('splits') splits(@Query('orderId') o?: string) {
    return this.service.splits(o ? +o : undefined);
  }
  @Get('history') history(@Query('orderId') o?: string) {
    return this.service.history(o ? +o : undefined);
  }

  // ── Per-tab writes ─────────────────────────────────────────
  @Post('locations') createLocation(@Body() b: any) {
    return this.detail.createLocation(b);
  }
  @Patch('locations/:id') updateLocation(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateLocation(+id, b);
  }
  @Delete('locations/:id') removeLocation(@Param('id') id: string) {
    return this.detail.removeLocation(+id);
  }

  @Post('sources') createSource(@Body() b: any) {
    return this.detail.createSource(b);
  }
  @Patch('sources/:id') updateSource(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateSource(+id, b);
  }
  @Delete('sources/:id') removeSource(@Param('id') id: string) {
    return this.detail.removeSource(+id);
  }

  @Post('dependencies') createDependency(@Body() b: any) {
    return this.detail.createDependency(b);
  }
  @Patch('dependencies/:id') updateDependency(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateDependency(+id, b);
  }
  @Delete('dependencies/:id') removeDependency(@Param('id') id: string) {
    return this.detail.removeDependency(+id);
  }

  @Post('splits') createSplit(@Body() b: any) {
    return this.detail.createSplit(b);
  }
  @Patch('splits/:id') updateSplit(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateSplit(+id, b);
  }
  @Delete('splits/:id') removeSplit(@Param('id') id: string) {
    return this.detail.removeSplit(+id);
  }

  // ── Production orders ──────────────────────────────────────
  @Get()
  findAll() {
    return this.service.orders();
  }

  // The validation checklist, so the page can show it before submitting.
  @Get(':id/validate')
  validate(@Param('id') id: string) {
    return this.service.validate(+id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.order(+id);
  }

  @Post()
  create(@Body() body: any) {
    return this.service.create(body);
  }

  // Every status move comes through here, so each passes the same gate and
  // lands in the history.
  @Post(':id/status')
  changeStatus(@Param('id') id: string, @Body() body: any) {
    return this.service.changeStatus(+id, body.status, body.changedBy, body.reason);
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
