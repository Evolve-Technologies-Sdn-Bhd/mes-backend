import { Controller, Get, Post, Delete, Body, Param } from '@nestjs/common';
import { WipService, WIP_VOCABULARY } from './wip.service';

// WIP & Output Control. The literal routes are declared before the `:id` ones.
@Controller('wip-output')
export class WipController {
  constructor(private readonly service: WipService) {}

  @Get('vocabulary') vocabulary() {
    return WIP_VOCABULARY;
  }
  @Get('form-options') formOptions() {
    return this.service.formOptions();
  }

  // ── Production Output ──────────────────────────────────────
  @Get('output-records') outputRecords() {
    return this.service.outputRecords();
  }
  @Get('yields') yields() {
    return this.service.yields();
  }
  @Get('output-history') outputHistory() {
    return this.service.outputHistory();
  }
  @Get('confirmations') confirmations() {
    return this.service.confirmations();
  }
  @Post('confirmations') confirm(@Body() b: any) {
    return this.service.confirm(b);
  }
  @Get('reversals') reversals() {
    return this.service.reversals();
  }
  @Post('reversals') reverse(@Body() b: any) {
    return this.service.reverse(b);
  }
  @Post('reversals/:id/approve') approveReversal(@Param('id') id: string, @Body() b: any) {
    return this.service.decideReversal(+id, 'APPLIED', b?.by);
  }
  @Post('reversals/:id/reject') rejectReversal(@Param('id') id: string, @Body() b: any) {
    return this.service.decideReversal(+id, 'REJECTED', b?.by);
  }

  // ── Identifiers ────────────────────────────────────────────
  @Get('identifiers') identifiers() {
    return this.service.identifiers();
  }
  @Get('identifiers/output') outputIdentifiers() {
    return this.service.identifiers('output');
  }
  @Post('identifiers/:id/print') print(@Param('id') id: string) {
    return this.service.setIdentifier(+id, 'PRINTED');
  }
  @Post('identifiers/:id/void') voidIdentifier(@Param('id') id: string) {
    return this.service.setIdentifier(+id, 'VOID');
  }

  // ── Work in Progress ───────────────────────────────────────
  @Get('units') units() {
    return this.service.units();
  }
  @Get('lots') lots() {
    return this.service.lots();
  }
  @Get('transactions') transactions() {
    return this.service.transactions();
  }
  @Get('split-merges') splitMerges() {
    return this.service.splitMerges();
  }
  @Post('split-merges/split') split(@Body() b: any) {
    return this.service.split(b);
  }
  @Post('split-merges/merge') merge(@Body() b: any) {
    return this.service.merge(b);
  }
  @Delete('split-merges/:id') undoSplitMerge(@Param('id') id: string) {
    return this.service.undoSplitMerge(+id);
  }
  @Get('holds') holds() {
    return this.service.holds();
  }
  @Post('holds') placeHold(@Body() b: any) {
    return this.service.placeHold(b);
  }
  @Post('holds/:id/release') releaseHold(@Param('id') id: string, @Body() b: any) {
    return this.service.releaseHold(+id, b?.by);
  }
  @Get('reworks') reworks() {
    return this.service.reworks();
  }
  @Post('reworks') createRework(@Body() b: any) {
    return this.service.createRework(b);
  }
  @Post('reworks/:id/approve') completeRework(@Param('id') id: string) {
    return this.service.completeRework(+id);
  }
  @Delete('reworks/:id') removeRework(@Param('id') id: string) {
    return this.service.removeRework(+id);
  }

  // ── WIP Movement ───────────────────────────────────────────
  @Get('movements') movements() {
    return this.service.movements();
  }
  @Post('movements') move(@Body() b: any) {
    return this.service.move(b);
  }
  @Delete('movements/:id') undoMove(@Param('id') id: string) {
    return this.service.undoMove(+id);
  }

  @Get('genealogy') genealogy() {
    return this.service.genealogy();
  }
}
