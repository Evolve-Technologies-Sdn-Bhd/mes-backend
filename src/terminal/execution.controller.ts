import { Controller, Get, Post, Delete, Body, Param, Query } from '@nestjs/common';
import { ExecutionService } from './execution.service';

// Production Execution: the office's read of what the terminals recorded, and
// the one place it can be corrected.
@Controller('execution')
export class ExecutionController {
  constructor(private readonly service: ExecutionService) {}

  @Get('sessions') sessions() {
    return this.service.sessions();
  }

  // ── Production Results ─────────────────────────────────────
  @Get('results/quantity') quantity() {
    return this.service.quantity();
  }
  @Get('results/reject-scrap') rejectScrap() {
    return this.service.rejectScrap();
  }
  @Get('results/parameters') parameters() {
    return this.service.parameters();
  }
  @Get('results/labour') labour() {
    return this.service.labour();
  }
  @Get('results/machine') machine() {
    return this.service.machine();
  }

  @Get('events') events() {
    return this.service.events();
  }

  // ── Completion & Traceability ──────────────────────────────
  @Get('completions') completions() {
    return this.service.completions();
  }
  @Get('status-history') statusHistory() {
    return this.service.statusHistory();
  }
  @Get('corrections/options') correctionOptions(@Query('jobId') jobId?: string) {
    return this.service.correctionOptions(jobId ? +jobId : null);
  }
  @Get('corrections') corrections() {
    return this.service.corrections();
  }
  @Post('corrections') createCorrection(@Body() b: any) {
    return this.service.createCorrection(b);
  }
  @Delete('corrections/:id') removeCorrection(@Param('id') id: string) {
    return this.service.removeCorrection(+id);
  }
}
