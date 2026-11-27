import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { PmService } from './pm.service';
import * as V from './pm.options';

const plan = (id?: string) => (id ? Number(id) : undefined);

// Preventive maintenance plans: saved whole from the wizard, then listed part
// by part for the page's tabs. The schedule alone is kept apart, so planners
// can change it after approval.
@Controller('preventive-maintenance')
export class PmController {
  constructor(private readonly service: PmService) {}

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
  @Post('plans') create(@Body() b: any) {
    return this.service.save(b, undefined, b?.by);
  }
  @Put('plans/:id') update(@Param('id') id: string, @Body() b: any) {
    return this.service.save(b, +id);
  }
  @Delete('plans/:id') remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
  @Post('plans/:id/:action') act(@Param('id') id: string, @Param('action') action: string, @Body() b: any) {
    return this.service.act(+id, action, b ?? {});
  }

  @Get('asset-assignments') assetAssignments(@Query('planId') planId?: string) {
    return this.service.assetAssignments(plan(planId));
  }
  @Get('tasks') tasks(@Query('planId') planId?: string) {
    return this.service.tasks(plan(planId));
  }
  @Get('checklist') checklist(@Query('planId') planId?: string) {
    return this.service.checklist(plan(planId));
  }
  @Get('triggers') triggers(@Query('planId') planId?: string) {
    return this.service.triggers(plan(planId));
  }

  @Get('schedules') schedules(@Query('planId') planId?: string) {
    return this.service.schedules(plan(planId));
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

  @Get('resources') resources(@Query('planId') planId?: string) {
    return this.service.resources(plan(planId));
  }
  @Get('spare-parts') spareParts(@Query('planId') planId?: string) {
    return this.service.spareParts(plan(planId));
  }
  @Get('tools') tools(@Query('planId') planId?: string) {
    return this.service.tools(plan(planId));
  }
  @Get('safety') safety(@Query('planId') planId?: string) {
    return this.service.safety(plan(planId));
  }

  @Get('generation-rules') generationRules(@Query('planId') planId?: string) {
    return this.service.generationRules(plan(planId));
  }
  @Get('tolerance-rules') toleranceRules(@Query('planId') planId?: string) {
    return this.service.toleranceRules(plan(planId));
  }
  @Get('overdue-actions') overdueActions(@Query('planId') planId?: string) {
    return this.service.overdueActions(plan(planId));
  }
  @Get('history') history(@Query('planId') planId?: string) {
    return this.service.history(plan(planId));
  }
}
