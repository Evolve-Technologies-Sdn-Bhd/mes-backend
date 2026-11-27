import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { TerminalService } from './terminal.service';
import { TerminalActivityService } from './terminal-activity.service';
import { VOCABULARY } from './terminal.options';

// The Operator Terminal, under Execution. Everything a station's screens read
// and write; the literal routes are declared before the `:id` ones.
@Controller('terminal')
export class TerminalController {
  constructor(
    private readonly service: TerminalService,
    private readonly activity: TerminalActivityService,
  ) {}

  // ── Choosing a terminal ────────────────────────────────────
  @Get('vocabulary') vocabulary() {
    return VOCABULARY;
  }
  @Get('terminals') terminals() {
    return this.service.terminals();
  }
  @Get('terminals/:id/options') options(@Param('id') id: string) {
    return this.service.options(+id);
  }

  // ── What the station is doing ──────────────────────────────
  @Get('home') home(@Query('terminalId') t: string, @Query('operationCode') op: string, @Query('machineId') m?: string) {
    return this.service.home(+t, op, m ? +m : null);
  }
  @Get('work-orders/:operationId') workOrder(@Param('operationId') id: string) {
    return this.service.workOrder(+id);
  }
  @Get('work-instruction/:operationId') workInstruction(@Param('operationId') id: string) {
    return this.service.workInstruction(+id);
  }
  @Get('workers') workers() {
    return this.service.workers();
  }
  @Get('assets') assets(@Query('machineId') m: string) {
    return this.service.assets(+m);
  }
  @Get('materials/:id/lots') lots(@Param('id') id: string) {
    return this.service.lots(+id);
  }
  @Get('materials/:id/substitutes') substitutes(@Param('id') id: string) {
    return this.service.substitutes(+id);
  }

  // ── Jobs ───────────────────────────────────────────────────
  @Post('jobs') start(@Body() b: any) {
    return this.service.start(b);
  }
  @Get('jobs/:id') job(@Param('id') id: string) {
    return this.service.job(+id);
  }
  @Post('jobs/:id/resume') resume(@Param('id') id: string, @Body() b: any) {
    return this.service.resume(+id, b);
  }
  @Post('jobs/:id/try-run/start') startTryRun(@Param('id') id: string, @Body() b: any) {
    return this.service.startTryRun(+id, b?.by);
  }
  @Post('jobs/:id/try-run/end') endTryRun(@Param('id') id: string, @Body() b: any) {
    return this.service.endTryRun(+id, b);
  }
  @Post('jobs/:id/stop') stop(@Param('id') id: string, @Body() b: any) {
    return this.service.stop(+id, b);
  }
  @Post('jobs/:id/complete') complete(@Param('id') id: string, @Body() b: any) {
    return this.service.complete(+id, b);
  }
  @Post('jobs/:id/materials') addMaterial(@Param('id') id: string, @Body() b: any) {
    return this.service.addMaterial(+id, b);
  }
  @Patch('jobs/:id/materials') saveBalances(@Param('id') id: string, @Body() b: any) {
    return this.service.saveBalances(+id, b?.rows ?? []);
  }

  // ── Activity: setup, changeover and everything else done on the floor ──
  @Get('form-options') formOptions() {
    return this.activity.formOptions();
  }
  @Get('lookup') lookup(@Query('woNo') woNo: string, @Query('operationCode') op: string, @Query('terminalId') t?: string) {
    return this.activity.lookup(woNo, op, t ? +t : undefined);
  }
  @Post('materials/verify') verify(@Body() b: any) {
    return this.activity.verifyMaterial(b);
  }
  @Get('replenishments') replenishments(@Query('terminalId') t: string) {
    return this.activity.replenishments(+t);
  }
  @Get('events/open') openEvent(@Query('terminalId') t: string, @Query('eventType') type: string) {
    return this.activity.openEvent(+t, type);
  }
  @Post('changes') change(@Body() b: any) {
    return this.activity.change(b);
  }
  @Post('events/:id/advance') advance(@Param('id') id: string, @Body() b: any) {
    return this.activity.advance(+id, b);
  }
}
