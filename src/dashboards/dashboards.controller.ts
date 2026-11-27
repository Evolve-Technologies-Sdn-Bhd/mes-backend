import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { DashboardsService } from './dashboards.service';
import { ChartQuery, DashboardDataService } from './dashboard-data.service';
import { GuidesService } from './guides.service';

@Controller('dashboards')
export class DashboardsController {
  constructor(
    private readonly boards: DashboardsService,
    private readonly data: DashboardDataService,
  ) {}

  // The fixed paths come before ':id'.
  @Get() list(@Query('userId') userId: string) { return this.boards.list(userId); }
  @Get('templates') templates() { return this.boards.templates(); }
  @Get('sources') sources() { return this.data.catalog(); }
  @Post('query') query(@Body() b: ChartQuery) { return this.data.query(b); }
  @Post('values') values(@Body() b: { source: string; dim: string; range?: ChartQuery['range'] }) { return this.data.values(b); }

  @Post() create(@Body() b: any) { return this.boards.create(b); }
  @Get(':id') get(@Param('id', ParseIntPipe) id: number, @Query('userId') userId: string) { return this.boards.get(id, userId); }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() b: any) { return this.boards.update(id, b); }
  @Post(':id/duplicate') duplicate(@Param('id', ParseIntPipe) id: number, @Body() b: any) { return this.boards.duplicate(id, b); }
  @Put(':id/shares') share(@Param('id', ParseIntPipe) id: number, @Body() b: any) { return this.boards.share(id, b); }
  @Delete(':id') remove(@Param('id', ParseIntPipe) id: number, @Query('userId') userId: string) { return this.boards.remove(id, userId); }
}

@Controller('guides')
export class GuidesController {
  constructor(private readonly guides: GuidesService) {}

  @Get() mine(@Query('userId') userId: string) { return this.guides.forUser(userId); }
  @Get('all') all() { return this.guides.all(); }
  @Post() create(@Body() b: any) { return this.guides.create(b); }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() b: any) { return this.guides.update(id, b); }
  @Delete(':id') remove(@Param('id', ParseIntPipe) id: number) { return this.guides.remove(id); }
  @Put(':id/progress') progress(@Param('id', ParseIntPipe) id: number, @Body() b: any) { return this.guides.progress(id, b); }
}
