import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { MaterialPlanningService } from './material-planning.service';

// Material Planning, under Planning. Each tab reads and writes its own list.
@Controller('material-planning')
export class MaterialPlanningController {
  constructor(private readonly service: MaterialPlanningService) {}

  // ── Requirements & availability ────────────────────────────
  @Get('requirements') requirements(@Query('workOrderId') w?: string) {
    return this.service.requirements(w ? +w : undefined);
  }
  @Get('availability') availability() {
    return this.service.availability();
  }
  // Looks at every open requirement again.
  @Post('check') check(@Body() b: any) {
    return this.service.runCheck(b?.changedBy);
  }

  // ── Receipts ───────────────────────────────────────────────
  @Get('receipts') receipts() {
    return this.service.receipts();
  }
  @Post('receipts') createReceipt(@Body() b: any) {
    return this.service.createReceipt(b);
  }
  @Patch('receipts/:id') updateReceipt(@Param('id') id: string, @Body() b: any) {
    return this.service.updateReceipt(+id, b);
  }
  @Delete('receipts/:id') removeReceipt(@Param('id') id: string) {
    return this.service.removeReceipt(+id);
  }

  // ── Shortages & substitutes ────────────────────────────────
  @Get('shortages') shortages() {
    return this.service.shortages();
  }
  @Patch('shortages/:id') updateShortage(@Param('id') id: string, @Body() b: any) {
    return this.service.updateShortage(+id, b);
  }
  @Delete('shortages/:id') removeShortage(@Param('id') id: string) {
    return this.service.removeShortage(+id);
  }

  @Get('substitutes') substitutes() {
    return this.service.substitutes();
  }
  @Post('substitutes') createSubstitute(@Body() b: any) {
    return this.service.createSubstitute(b);
  }
  @Patch('substitutes/:id') updateSubstitute(@Param('id') id: string, @Body() b: any) {
    return this.service.updateSubstitute(+id, b);
  }
  @Delete('substitutes/:id') removeSubstitute(@Param('id') id: string) {
    return this.service.removeSubstitute(+id);
  }

  // ── Reservations & allocations ─────────────────────────────
  @Get('reservations') reservations() {
    return this.service.reservations();
  }
  @Post('reservations') createReservation(@Body() b: any) {
    return this.service.createReservation(b);
  }
  @Patch('reservations/:id') updateReservation(@Param('id') id: string, @Body() b: any) {
    return this.service.updateReservation(+id, b);
  }
  @Delete('reservations/:id') removeReservation(@Param('id') id: string) {
    return this.service.removeReservation(+id);
  }

  @Get('allocations') allocations() {
    return this.service.allocations();
  }
  @Post('allocations') createAllocation(@Body() b: any) {
    return this.service.createAllocation(b);
  }
  @Patch('allocations/:id') updateAllocation(@Param('id') id: string, @Body() b: any) {
    return this.service.updateAllocation(+id, b);
  }
  @Delete('allocations/:id') removeAllocation(@Param('id') id: string) {
    return this.service.removeAllocation(+id);
  }

  // ── Exceptions & history ───────────────────────────────────
  @Get('exceptions') exceptions() {
    return this.service.exceptions();
  }
  @Get('history') history() {
    return this.service.history();
  }
}
