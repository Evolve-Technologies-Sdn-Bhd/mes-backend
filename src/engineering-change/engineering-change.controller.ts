import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { EngineeringChangeService } from './engineering-change.service';
import { EngineeringChangeDetailService } from './engineering-change-detail.service';
import { EngineeringChangeCatalogService } from './engineering-change-catalog.service';

// Engineering Change, under Product Engineering.
//
// Each tab reads its own flat list — narrowed by `?changeId=` or `?orderId=` —
// and writes through its own endpoints. All of those are declared before the
// `:id` routes so a path like `orders/12` is never read as a change id.
@Controller('engineering-changes')
export class EngineeringChangeController {
  constructor(
    private readonly service: EngineeringChangeService,
    private readonly detail: EngineeringChangeDetailService,
    private readonly catalog: EngineeringChangeCatalogService,
  ) {}

  // ── Lookups ────────────────────────────────────────────────
  // Everything an affected object can be, with its current revision.
  @Get('catalog') objectCatalog(@Query('type') type?: string) {
    return this.catalog.list(type);
  }
  @Get('next-numbers') nextNumbers() {
    return this.service.nextNumbers();
  }

  // ── Per-tab reads ──────────────────────────────────────────
  @Get('requests') requests(@Query('changeId') c?: string) {
    return this.service.requests(c ? +c : undefined);
  }
  @Get('objects') objects(@Query('changeId') c?: string) {
    return this.service.objects(c ? +c : undefined);
  }
  @Get('impacts') impacts(@Query('changeId') c?: string) {
    return this.service.impacts(c ? +c : undefined);
  }
  @Get('orders') orders(@Query('changeId') c?: string) {
    return this.service.orders(c ? +c : undefined);
  }
  @Get('orders/:id') order(@Param('id') id: string) {
    return this.service.order(+id);
  }
  @Get('implementations') implementations(@Query('orderId') o?: string) {
    return this.service.implementations(o ? +o : undefined);
  }
  @Get('effectivities') effectivities(@Query('orderId') o?: string) {
    return this.service.effectivities(o ? +o : undefined);
  }
  @Get('notices') notices(@Query('orderId') o?: string) {
    return this.service.notices(o ? +o : undefined);
  }
  @Get('history') history(@Query('changeId') c?: string) {
    return this.service.history(c ? +c : undefined);
  }

  // ── Per-tab writes ─────────────────────────────────────────
  @Post('requests') createRequest(@Body() b: any) {
    return this.detail.createRequest(b);
  }
  @Patch('requests/:id') updateRequest(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateRequest(+id, b);
  }
  @Delete('requests/:id') removeRequest(@Param('id') id: string) {
    return this.detail.removeRequest(+id);
  }

  @Post('objects') createObject(@Body() b: any) {
    return this.detail.createObject(b);
  }
  @Patch('objects/:id') updateObject(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateObject(+id, b);
  }
  @Delete('objects/:id') removeObject(@Param('id') id: string) {
    return this.detail.removeObject(+id);
  }

  @Post('impacts') createImpact(@Body() b: any) {
    return this.detail.createImpact(b);
  }
  @Patch('impacts/:id') updateImpact(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateImpact(+id, b);
  }
  @Delete('impacts/:id') removeImpact(@Param('id') id: string) {
    return this.detail.removeImpact(+id);
  }

  @Post('orders') createOrder(@Body() b: any) {
    return this.detail.createOrder(b);
  }
  @Patch('orders/:id') updateOrder(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateOrder(+id, b);
  }
  @Delete('orders/:id') removeOrder(@Param('id') id: string) {
    return this.detail.removeOrder(+id);
  }

  @Patch('implementations/:id') updateImplementation(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateImplementation(+id, b);
  }
  @Delete('implementations/:id') removeImplementation(@Param('id') id: string) {
    return this.detail.removeImplementation(+id);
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

  @Post('notices') createNotice(@Body() b: any) {
    return this.detail.createNotice(b);
  }
  @Patch('notices/:id') updateNotice(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateNotice(+id, b);
  }
  @Delete('notices/:id') removeNotice(@Param('id') id: string) {
    return this.detail.removeNotice(+id);
  }

  // ── Engineering changes ────────────────────────────────────
  @Get()
  findAll() {
    return this.service.changes();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.change(+id);
  }

  @Post()
  create(@Body() body: any) {
    return this.service.create(body);
  }

  // The row menu's Submit / Review / Approve / Reject / … all come through
  // here, so every move passes the same gate and lands in the history.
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
