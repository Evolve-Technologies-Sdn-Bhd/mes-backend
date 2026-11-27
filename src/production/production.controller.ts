import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import {
  ProductionService,
  StartRunDto,
  UpdateRunDto,
  RunMaterialUsageDto,
} from './production.service';

@Controller('production')
export class ProductionController {
  constructor(private readonly service: ProductionService) {}

  // Scanned QR (work order number) -> order + steps + any live run.
  @Get('scan/:code')
  scan(@Param('code') code: string) {
    return this.service.scan(code);
  }

  // WIP board
  @Get('wip')
  wip() {
    return this.service.wip();
  }

  // Flat material-consumption rows for the dashboard chart.
  @Get('material-usage')
  materialUsage() {
    return this.service.materialUsage();
  }

  @Get('runs')
  findAll(@Query('status') status?: string) {
    return this.service.findAll(status);
  }

  @Post('runs')
  start(@Body() body: StartRunDto) {
    return this.service.start(body);
  }

  @Patch('runs/:id')
  update(@Param('id') id: string, @Body() body: UpdateRunDto) {
    return this.service.update(+id, body);
  }

  // Operator submits how much of each issued material was used.
  @Patch('runs/:id/materials')
  saveMaterials(@Param('id') id: string, @Body() body: { materials: RunMaterialUsageDto[] }) {
    return this.service.saveMaterials(+id, body?.materials ?? []);
  }

  @Delete('runs/:id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
