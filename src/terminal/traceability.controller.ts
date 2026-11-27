import { Controller, Get } from '@nestjs/common';
import { TraceabilityService } from './traceability.service';

// Traceability: read only.
@Controller('traceability')
export class TraceabilityController {
  constructor(private readonly service: TraceabilityService) {}

  @Get('material-usage') materialUsage() {
    return this.service.materialUsage();
  }
  @Get('production') production() {
    return this.service.production();
  }
  @Get('genealogy/tree') tree() {
    return this.service.tree();
  }
  @Get('genealogy/timeline') timeline() {
    return this.service.timeline();
  }
}
