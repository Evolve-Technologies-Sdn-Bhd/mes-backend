import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CalService } from './cal.service';
import * as V from './cal.options';

const plan = (id?: string) => (id ? Number(id) : undefined);

// Calibration: plans (with their points and procedure), schedules, records
// (with execution, results and certificate), and review — failures,
// corrective actions, approval and label, and the audit trail.
@Controller('calibration')
export class CalController {
  constructor(private readonly service: CalService) {}

  @Get('vocabulary') vocabulary() {
    return V;
  }
  @Get('options/:kind') options(@Param('kind') kind: string) {
    return this.service.options(kind);
  }

  @Get('plans') plans() {
    return this.service.plans();
  }
  @Get('plans/:id') detail(@Param('id') id: string) {
    return this.service.detail(+id);
  }
  @Post('plans') createPlan(@Body() b: any) {
    return this.service.savePlan(b, undefined, b?.by);
  }
  @Put('plans/:id') updatePlan(@Param('id') id: string, @Body() b: any) {
    return this.service.savePlan(b, +id);
  }
  @Delete('plans/:id') removePlan(@Param('id') id: string) {
    return this.service.removePlan(+id);
  }
  @Get('points') points(@Query('planId') id?: string) {
    return this.service.points(plan(id));
  }
  @Get('control') control(@Query('planId') id?: string) {
    return this.service.control(plan(id));
  }

  @Get('schedules') schedules(@Query('planId') id?: string) {
    return this.service.schedules(plan(id));
  }
  @Post('schedules') createSchedule(@Body() b: any) {
    return this.service.createSchedule(b);
  }
  @Patch('schedules/:id') updateSchedule(@Param('id') id: string, @Body() b: any) {
    return this.service.updateSchedule(+id, b);
  }
  @Delete('schedules/:id') removeSchedule(@Param('id') id: string) {
    return this.service.removeSchedule(+id);
  }

  @Get('records') records(@Query('planId') id?: string) {
    return this.service.records(plan(id));
  }
  @Post('records') createRecord(@Body() b: any) {
    return this.service.createRecord(b);
  }
  @Delete('records/:id') removeRecord(@Param('id') id: string) {
    return this.service.removeRecord(+id);
  }
  @Post('records/:id/approve') approve(@Param('id') id: string, @Body() b: any) {
    return this.service.decide(+id, 'approve', b ?? {});
  }
  @Post('records/:id/reject') reject(@Param('id') id: string, @Body() b: any) {
    return this.service.decide(+id, 'reject', b ?? {});
  }
  @Get('executions') executions(@Query('planId') id?: string) {
    return this.service.executions(plan(id));
  }
  @Get('results') results(@Query('planId') id?: string) {
    return this.service.results(plan(id));
  }
  @Get('certificates') certificates(@Query('planId') id?: string) {
    return this.service.certificates(plan(id));
  }
  @Post('certificates') createCertificate(@Body() b: any) {
    return this.service.createCertificate(b);
  }
  @Delete('certificates/:id') removeCertificate(@Param('id') id: string) {
    return this.service.removeCertificate(+id);
  }

  @Get('approvals') approvals(@Query('planId') id?: string) {
    return this.service.approvals(plan(id));
  }
  @Post('labels') createLabel(@Body() b: any) {
    return this.service.createLabel(b);
  }
  @Get('failures') failures(@Query('planId') id?: string) {
    return this.service.failures(plan(id));
  }
  @Post('failures') createFailure(@Body() b: any) {
    return this.service.createFailure(b);
  }
  @Patch('failures/:id') updateFailure(@Param('id') id: string, @Body() b: any) {
    return this.service.updateFailure(+id, b);
  }
  @Delete('failures/:id') removeFailure(@Param('id') id: string) {
    return this.service.removeFailure(+id);
  }
  @Get('actions') actions(@Query('planId') id?: string) {
    return this.service.actions(plan(id));
  }
  @Post('actions') createAction(@Body() b: any) {
    return this.service.createAction(b);
  }
  @Patch('actions/:id') updateAction(@Param('id') id: string, @Body() b: any) {
    return this.service.updateAction(+id, b);
  }
  @Delete('actions/:id') removeAction(@Param('id') id: string) {
    return this.service.removeAction(+id);
  }
  @Get('audit') audit(@Query('planId') id?: string) {
    return this.service.auditTrail(plan(id));
  }
}
