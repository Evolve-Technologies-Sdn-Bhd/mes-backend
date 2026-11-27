import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { MwoService } from './mwo.service';
import * as V from './mwo.options';

const wo = (id?: string) => (id ? Number(id) : undefined);

// Maintenance work orders: planned through the wizard, then worked, proven
// and closed through the records below, each listed across orders or for one.
@Controller('maintenance-work-orders')
export class MwoController {
  constructor(private readonly service: MwoService) {}

  @Get('vocabulary') vocabulary() {
    return V;
  }
  @Get('options/:kind') options(@Param('kind') kind: string) {
    return this.service.options(kind);
  }
  @Post('generate-pm') generatePm() {
    return this.service.generatePm();
  }

  @Get('work-orders') workOrders() {
    return this.service.workOrders();
  }
  @Get('work-orders/:id') detail(@Param('id') id: string) {
    return this.service.detail(+id);
  }
  @Post('work-orders') create(@Body() b: any) {
    return this.service.create(b, b?.by);
  }
  @Put('work-orders/:id') update(@Param('id') id: string, @Body() b: any) {
    return this.service.update(+id, b, b?.by);
  }
  @Delete('work-orders/:id') remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
  @Post('work-orders/:id/release') release(@Param('id') id: string, @Body() b: any) {
    return this.service.release(+id, b?.by);
  }

  @Get('tasks') tasks(@Query('workOrderId') id?: string) {
    return this.service.tasks(wo(id));
  }
  @Get('assignments') assignments(@Query('workOrderId') id?: string) {
    return this.service.assignments(wo(id));
  }
  @Get('resources') resources(@Query('workOrderId') id?: string) {
    return this.service.resources(wo(id));
  }
  @Get('spare-parts') spareParts(@Query('workOrderId') id?: string) {
    return this.service.spareParts(wo(id));
  }
  @Get('permits') permits(@Query('workOrderId') id?: string) {
    return this.service.permits(wo(id));
  }
  @Patch('permits/:id') issuePermit(@Param('id') id: string, @Body() b: any) {
    return this.service.issuePermit(+id, b);
  }
  @Post('permits/:id/close') closePermit(@Param('id') id: string) {
    return this.service.closePermit(+id);
  }
  @Get('isolations') isolations(@Query('workOrderId') id?: string) {
    return this.service.isolations(wo(id));
  }
  @Post('isolations/:id/isolate') isolate(@Param('id') id: string, @Body() b: any) {
    return this.service.isolate(+id, 'isolate', b?.by);
  }
  @Post('isolations/:id/restore') restore(@Param('id') id: string, @Body() b: any) {
    return this.service.isolate(+id, 'restore', b?.by);
  }

  @Get('events') events(@Query('workOrderId') id?: string) {
    return this.service.events(wo(id));
  }
  @Post('events') createEvent(@Body() b: any) {
    return this.service.createEvent(b);
  }
  @Delete('events/:id') removeEvent(@Param('id') id: string) {
    return this.service.removeEvent(+id);
  }
  @Get('labour') labour(@Query('workOrderId') id?: string) {
    return this.service.labour(wo(id));
  }
  @Get('tool-usage') toolUsage(@Query('workOrderId') id?: string) {
    return this.service.toolUsage(wo(id));
  }
  @Get('material-usage') materialUsage(@Query('workOrderId') id?: string) {
    return this.service.materialUsage(wo(id));
  }
  @Get('measurements') measurements(@Query('workOrderId') id?: string) {
    return this.service.measurements(wo(id));
  }
  @Get('task-completions') completions(@Query('workOrderId') id?: string) {
    return this.service.completions(wo(id));
  }
  @Post('task-completions') createCompletion(@Body() b: any) {
    return this.service.createCompletion(b);
  }
  @Delete('task-completions/:id') removeCompletion(@Param('id') id: string) {
    return this.service.removeCompletion(+id);
  }

  @Get('diagnoses') diagnoses(@Query('workOrderId') id?: string) {
    return this.service.diagnoses(wo(id));
  }
  @Post('diagnoses') createDiagnosis(@Body() b: any) {
    return this.service.createDiagnosis(b);
  }
  @Delete('diagnoses/:id') removeDiagnosis(@Param('id') id: string) {
    return this.service.removeDiagnosis(+id);
  }
  @Get('repairs') repairs(@Query('workOrderId') id?: string) {
    return this.service.repairs(wo(id));
  }
  @Post('repairs') createRepair(@Body() b: any) {
    return this.service.createRepair(b);
  }
  @Delete('repairs/:id') removeRepair(@Param('id') id: string) {
    return this.service.removeRepair(+id);
  }
  @Get('tests') tests(@Query('workOrderId') id?: string) {
    return this.service.tests(wo(id));
  }
  @Post('tests') createTest(@Body() b: any) {
    return this.service.createTest(b);
  }
  @Get('handovers') handovers(@Query('workOrderId') id?: string) {
    return this.service.handovers(wo(id));
  }
  @Post('handovers') createHandover(@Body() b: any) {
    return this.service.createHandover(b);
  }

  @Get('exceptions') exceptions(@Query('workOrderId') id?: string) {
    return this.service.exceptions(wo(id));
  }
  @Post('exceptions') createException(@Body() b: any) {
    return this.service.createException(b);
  }
  @Patch('exceptions/:id') updateException(@Param('id') id: string, @Body() b: any) {
    return this.service.updateException(+id, b);
  }
  @Delete('exceptions/:id') removeException(@Param('id') id: string) {
    return this.service.removeException(+id);
  }
  @Get('corrections') corrections(@Query('workOrderId') id?: string) {
    return this.service.corrections(wo(id));
  }
  @Post('corrections') createCorrection(@Body() b: any) {
    return this.service.createCorrection(b);
  }
  @Delete('corrections/:id') removeCorrection(@Param('id') id: string) {
    return this.service.removeCorrection(+id);
  }
  @Get('approvals') approvals(@Query('workOrderId') id?: string) {
    return this.service.approvals(wo(id));
  }
  @Post('approvals/:id/approve') approve(@Param('id') id: string, @Body() b: any) {
    return this.service.decide(+id, 'approve', b ?? {});
  }
  @Post('approvals/:id/reject') reject(@Param('id') id: string, @Body() b: any) {
    return this.service.decide(+id, 'reject', b ?? {});
  }
  @Get('closures') closures(@Query('workOrderId') id?: string) {
    return this.service.closures(wo(id));
  }
  @Post('closures') createClosure(@Body() b: any) {
    return this.service.createClosure(b);
  }
  @Get('history') history(@Query('workOrderId') id?: string) {
    return this.service.history(wo(id));
  }
}
