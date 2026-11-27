import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { WorkOrdersService, WorkOrderDto } from './work-orders.service';

@Controller('work-orders')
export class WorkOrdersController {
  constructor(private readonly service: WorkOrdersService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  // Static routes before the :id param route.
  @Get('stock-check')
  stockCheck(@Query('bomListId') bomListId: string) {
    return this.service.stockCheck(+bomListId);
  }

  @Get('process-templates')
  processTemplates() {
    return this.service.listProcessTemplates();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: WorkOrderDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: WorkOrderDto) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
