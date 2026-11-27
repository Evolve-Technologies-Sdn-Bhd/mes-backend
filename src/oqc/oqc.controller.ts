import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { OqcService, OqcDto } from './oqc.service';

@Controller('oqc')
export class OqcController {
  constructor(private readonly service: OqcService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: OqcDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: OqcDto) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
