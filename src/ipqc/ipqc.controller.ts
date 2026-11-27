import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { IpqcService, IpqcDto } from './ipqc.service';

@Controller('ipqc')
export class IpqcController {
  constructor(private readonly service: IpqcService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: IpqcDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: IpqcDto) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
