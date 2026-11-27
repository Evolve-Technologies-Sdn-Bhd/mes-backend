import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { HistoryService } from './history.service';
import * as V from './history.options';

const asset = (id?: string) => (id ? Number(id) : undefined);

// Maintenance history & reliability: each asset's timeline, failures,
// repairs and what they consumed; repeat failures, PM compliance, reliability
// measures, condition readings, cost and warranty claims; and its documents.
@Controller('maintenance-history')
export class HistoryController {
  constructor(private readonly service: HistoryService) {}

  @Get('vocabulary') vocabulary() {
    return V;
  }
  @Get('options/:kind') options(@Param('kind') kind: string) {
    return this.service.options(kind);
  }

  @Get('timeline') timeline(@Query('assetId') id?: string) {
    return this.service.timeline(asset(id));
  }
  @Get('failures') failures(@Query('assetId') id?: string) {
    return this.service.failureHistory(asset(id));
  }
  @Get('repairs') repairs(@Query('assetId') id?: string) {
    return this.service.repairHistory(asset(id));
  }
  @Get('parts') parts(@Query('assetId') id?: string) {
    return this.service.parts(asset(id));
  }
  @Post('parts') createVendor(@Body() b: any) {
    return this.service.createVendor(b ?? {});
  }
  @Patch('parts/:id') updateVendor(@Param('id') id: string, @Body() b: any) {
    return this.service.updateVendor(id, b ?? {});
  }
  @Delete('parts/:id') removeVendor(@Param('id') id: string) {
    return this.service.removeVendor(id);
  }

  @Get('repeat-failures') repeats(@Query('assetId') id?: string) {
    return this.service.repeats(asset(id));
  }
  @Get('pm-compliance') pm(@Query('assetId') id?: string) {
    return this.service.pmCompliance(asset(id));
  }
  @Get('reliability') reliability(@Query('assetId') id?: string) {
    return this.service.reliability(asset(id));
  }
  @Get('condition') condition(@Query('assetId') id?: string) {
    return this.service.condition(asset(id));
  }
  @Get('costs') costs(@Query('assetId') id?: string) {
    return this.service.costs(asset(id));
  }

  @Get('warranty') warranty(@Query('assetId') id?: string) {
    return this.service.warranty(asset(id));
  }
  @Post('warranty') createClaim(@Body() b: any) {
    return this.service.createClaim(b ?? {});
  }
  @Patch('warranty/:id') updateClaim(@Param('id') id: string, @Body() b: any) {
    return this.service.updateClaim(+id, b ?? {});
  }
  @Delete('warranty/:id') removeClaim(@Param('id') id: string) {
    return this.service.removeClaim(+id);
  }

  @Get('documents') documents(@Query('assetId') id?: string) {
    return this.service.documents(asset(id));
  }
  @Get('documents/file') file(@Query('ref') ref: string) {
    return this.service.file(String(ref ?? ''));
  }
  @Post('documents') createDocuments(@Body() b: any) {
    return this.service.createDocuments(b ?? {});
  }
  @Delete('documents/:id') removeDocument(@Param('id') id: string) {
    return this.service.removeDocument(id);
  }

  @Get('snapshot') snapshot(@Query('assetId') id?: string) {
    return this.service.snapshot(asset(id));
  }
}
