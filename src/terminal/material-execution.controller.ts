import { Controller, Get, Post, Delete, Body, Param } from '@nestjs/common';
import { MaterialExecutionService } from './material-execution.service';

// Material Execution: the office's read of what was issued, loaded and consumed.
@Controller('material-execution')
export class MaterialExecutionController {
  constructor(private readonly service: MaterialExecutionService) {}

  @Get('executions') executions() {
    return this.service.executions();
  }
  @Get('consumptions') consumptions() {
    return this.service.consumptions();
  }
  @Get('issues') issues() {
    return this.service.issues();
  }
  @Get('verifications') verifications() {
    return this.service.verifications();
  }
  @Get('allocations') allocations() {
    return this.service.allocations();
  }
  @Get('variances') variances() {
    return this.service.variances();
  }
  @Get('references') references() {
    return this.service.references();
  }
  @Get('status-history') statusHistory() {
    return this.service.statusHistory();
  }

  @Get('reversals/options') reversalOptions() {
    return this.service.reversalOptions();
  }
  @Get('reversals') reversals() {
    return this.service.reversals();
  }
  @Post('reversals') createReversal(@Body() b: any) {
    return this.service.createReversal(b);
  }
  @Post('reversals/:id/approve') approveReversal(@Param('id') id: string, @Body() b: any) {
    return this.service.approveReversal(+id, b?.by);
  }
  @Delete('reversals/:id') removeReversal(@Param('id') id: string) {
    return this.service.removeReversal(+id);
  }
}
