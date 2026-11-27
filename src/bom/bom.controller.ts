import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { BomService, BomDto, BomRevisionInput } from './bom.service';

@Controller('boms')
export class BomController {
  constructor(private readonly service: BomService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: BomDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: BomDto) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }

  @Post(':id/revisions')
  addRevision(@Param('id') id: string, @Body() body: BomRevisionInput) {
    return this.service.addRevision(+id, body);
  }

  @Delete(':id/revisions/:revId')
  removeRevision(@Param('revId') revId: string) {
    return this.service.removeRevision(+revId);
  }
}
