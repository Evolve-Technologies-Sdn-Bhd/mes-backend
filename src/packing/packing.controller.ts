import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { PackingService, PackingDto } from './packing.service';

@Controller('packing')
export class PackingController {
  constructor(private readonly service: PackingService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: PackingDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: PackingDto) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
