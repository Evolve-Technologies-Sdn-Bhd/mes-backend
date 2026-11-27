import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { QualityService } from './quality.service';
import * as OPTIONS from './quality.options';

// Quality Management. Stages hang off their plan and characteristics off their
// stage in the URL, so the generic table's add / edit / delete calls land right.
@Controller('quality')
export class QualityController {
  constructor(private readonly service: QualityService) {}

  @Get('vocabulary') vocabulary() {
    return OPTIONS;
  }
  @Get('options/:kind') options(@Param('kind') kind: string) {
    return this.service.options(kind);
  }

  // ── Plans ──────────────────────────────────────────────────
  @Get('plans') plans() {
    return this.service.plans();
  }
  @Post('plans') createPlan(@Body() b: any) {
    return this.service.createPlan(b);
  }
  @Patch('plans/:id') updatePlan(@Param('id') id: string, @Body() b: any) {
    return this.service.updatePlan(+id, b);
  }
  @Delete('plans/:id') removePlan(@Param('id') id: string) {
    return this.service.removePlan(+id);
  }
  @Post('plans/:id/submit') submit(@Param('id') id: string, @Body() b: any) {
    return this.service.submit(+id, b?.by);
  }

  // ── Stages ─────────────────────────────────────────────────
  @Get('plans/:planId/stages') stages(@Param('planId') planId: string) {
    return this.service.stages(+planId);
  }
  @Post('plans/:planId/stages') createStage(@Param('planId') planId: string, @Body() b: any) {
    return this.service.createStage(+planId, b);
  }
  @Patch('plans/:planId/stages/:id') updateStage(@Param('planId') planId: string, @Param('id') id: string, @Body() b: any) {
    return this.service.updateStage(+planId, +id, b);
  }
  @Delete('plans/:planId/stages/:id') removeStage(@Param('planId') planId: string, @Param('id') id: string) {
    return this.service.removeStage(+planId, +id);
  }

  // ── Characteristics ────────────────────────────────────────
  @Get('stages/:stageId/characteristics') characteristics(@Param('stageId') stageId: string) {
    return this.service.characteristics(+stageId);
  }
  @Post('stages/:stageId/characteristics') createCharacteristic(@Param('stageId') stageId: string, @Body() b: any) {
    return this.service.createCharacteristic(+stageId, b);
  }
  @Patch('stages/:stageId/characteristics/:id') updateCharacteristic(@Param('stageId') stageId: string, @Param('id') id: string, @Body() b: any) {
    return this.service.updateCharacteristic(+stageId, +id, b);
  }
  @Delete('stages/:stageId/characteristics/:id') removeCharacteristic(@Param('stageId') stageId: string, @Param('id') id: string) {
    return this.service.removeCharacteristic(+stageId, +id);
  }

  // ── Approval & History ─────────────────────────────────────
  @Get('validations') validations() {
    return this.service.validations();
  }
  @Get('approvals') approvals() {
    return this.service.approvals();
  }
  @Post('approvals/:id/approve') approve(@Param('id') id: string, @Body() b: any) {
    return this.service.decide(+id, 'APPROVED', b?.by, b?.remarks);
  }
  @Post('approvals/:id/reject') reject(@Param('id') id: string, @Body() b: any) {
    return this.service.decide(+id, 'REJECTED', b?.by, b?.remarks);
  }
  @Get('history') history() {
    return this.service.history();
  }
}
