import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { MaterialRequisitionsService, RequisitionDto } from './material-requisitions.service';

@Controller('material-requisitions')
export class MaterialRequisitionsController {
  constructor(private readonly service: MaterialRequisitionsService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: RequisitionDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Partial<RequisitionDto>) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
