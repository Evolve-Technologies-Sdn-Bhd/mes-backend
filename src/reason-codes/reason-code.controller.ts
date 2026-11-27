import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import {
  ReasonCodeService,
  ReasonCategoryDto,
  ReasonGroupDto,
  ReasonSeverityDto,
  ReasonCodeDto,
} from './reason-code.service';

@Controller('reason-codes')
export class ReasonCodeController {
  constructor(private readonly service: ReasonCodeService) {}

  // ── Categories ─────────────────────────────────────────────
  @Get('categories')
  categories() {
    return this.service.categories();
  }

  @Post('categories')
  createCategory(@Body() body: ReasonCategoryDto) {
    return this.service.createCategory(body);
  }

  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body() body: ReasonCategoryDto) {
    return this.service.updateCategory(+id, body);
  }

  @Delete('categories/:id')
  removeCategory(@Param('id') id: string) {
    return this.service.removeCategory(+id);
  }

  // ── Groups ─────────────────────────────────────────────────
  @Get('groups')
  groups(@Query('categoryId') categoryId?: string) {
    return this.service.groups(categoryId ? +categoryId : undefined);
  }

  @Post('groups')
  createGroup(@Body() body: ReasonGroupDto) {
    return this.service.createGroup(body);
  }

  @Patch('groups/:id')
  updateGroup(@Param('id') id: string, @Body() body: ReasonGroupDto) {
    return this.service.updateGroup(+id, body);
  }

  @Delete('groups/:id')
  removeGroup(@Param('id') id: string) {
    return this.service.removeGroup(+id);
  }

  // ── Severity levels ────────────────────────────────────────
  @Get('severities')
  severities() {
    return this.service.severities();
  }

  @Post('severities')
  createSeverity(@Body() body: ReasonSeverityDto) {
    return this.service.createSeverity(body);
  }

  @Patch('severities/:id')
  updateSeverity(@Param('id') id: string, @Body() body: ReasonSeverityDto) {
    return this.service.updateSeverity(+id, body);
  }

  @Delete('severities/:id')
  removeSeverity(@Param('id') id: string) {
    return this.service.removeSeverity(+id);
  }

  // ── Configuration overview ─────────────────────────────────
  // Declared before the bare-root routes so "overview" is not read as an id.
  @Get('overview')
  overview() {
    return this.service.overview();
  }

  // ── Reason codes ───────────────────────────────────────────
  @Get()
  codes() {
    return this.service.codes();
  }

  @Post()
  createCode(@Body() body: ReasonCodeDto) {
    return this.service.createCode(body);
  }

  @Patch(':id')
  updateCode(@Param('id') id: string, @Body() body: ReasonCodeDto) {
    return this.service.updateCode(+id, body);
  }

  @Delete(':id')
  removeCode(@Param('id') id: string) {
    return this.service.removeCode(+id);
  }
}
