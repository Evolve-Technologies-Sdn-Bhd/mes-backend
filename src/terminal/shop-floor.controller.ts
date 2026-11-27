import { Controller, Get } from '@nestjs/common';
import { ShopFloorService } from './shop-floor.service';

// Shop Floor Monitoring: read only.
@Controller('shop-floor')
export class ShopFloorController {
  constructor(private readonly service: ShopFloorService) {}

  @Get('stations') stations() {
    return this.service.stations();
  }
  @Get('resources') resources() {
    return this.service.resources();
  }
  @Get('operators') operators() {
    return this.service.operators();
  }
  @Get('wip') wip() {
    return this.service.wip();
  }
  @Get('material-readiness') materialReadiness() {
    return this.service.materialReadiness();
  }
  @Get('work-order-progress') workOrderProgress() {
    return this.service.workOrderProgress();
  }
  @Get('operation-progress') operationProgress() {
    return this.service.operationProgress();
  }
  @Get('quantities') quantities() {
    return this.service.quantities();
  }
  @Get('downtimes') downtimes() {
    return this.service.downtimes();
  }
  @Get('parameters') parameters() {
    return this.service.parameters();
  }
  @Get('alerts') alerts() {
    return this.service.alerts();
  }
}
