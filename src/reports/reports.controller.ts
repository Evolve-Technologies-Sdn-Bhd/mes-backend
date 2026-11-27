import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ReportsService } from './reports.service';
import * as V from './reports.options';

// Reports & Analytics: each report is worked out from the live records when
// generated; the run is numbered, and every file or print made from it is
// logged for Report Generation History.
@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('vocabulary') vocabulary() {
    return V;
  }
  @Get('options') options() {
    return this.service.options();
  }
  @Get('history') history() {
    return this.service.history();
  }
  @Get('generations/:refNo') generation(@Param('refNo') refNo: string) {
    return this.service.generation(refNo);
  }
  @Post('generations/:id/outputs') logOutput(@Param('id') id: string, @Body() b: any) {
    return this.service.logOutput(+id, b ?? {});
  }
  @Post(':key/generate') generate(@Param('key') key: string, @Body() b: any) {
    return this.service.generate(key, b ?? {});
  }
}
