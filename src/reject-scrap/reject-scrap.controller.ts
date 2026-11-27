import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { RejectScrapService, RejectDto, ScrapDto } from './reject-scrap.service';

@Controller('rejects')
export class RejectsController {
  constructor(private readonly service: RejectScrapService) {}

  @Get() findAll() { return this.service.rejects(); }
  @Post() create(@Body() b: RejectDto) { return this.service.createReject(b); }
  @Patch(':id') update(@Param('id') id: string, @Body() b: RejectDto) { return this.service.updateReject(+id, b); }
  @Delete(':id') remove(@Param('id') id: string) { return this.service.removeReject(+id); }
}

@Controller('scraps')
export class ScrapsController {
  constructor(private readonly service: RejectScrapService) {}

  @Get() findAll() { return this.service.scraps(); }
  @Post() create(@Body() b: ScrapDto) { return this.service.createScrap(b); }
  @Patch(':id') update(@Param('id') id: string, @Body() b: ScrapDto) { return this.service.updateScrap(+id, b); }
  @Delete(':id') remove(@Param('id') id: string) { return this.service.removeScrap(+id); }
}
