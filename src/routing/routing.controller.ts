import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { RoutingService } from './routing.service';
import { RoutingDetailService } from './routing-detail.service';

// Routing Management. Each tab reads its own flat list, narrowed by
// `?routingId=` — the tabs below Overview are all "show me this routing's …".
@Controller('routings')
export class RoutingController {
  constructor(
    private readonly service: RoutingService,
    private readonly detail: RoutingDetailService,
  ) {}

  // Declared before `:id` so these are not swallowed by it.
  @Get('operations') operations(@Query('routingId') id?: string) {
    return this.service.operations(id ? +id : undefined);
  }
  @Get('relations') relations(@Query('routingId') id?: string) {
    return this.service.relations(id ? +id : undefined);
  }
  @Get('resources') resources(@Query('routingId') id?: string) {
    return this.service.resources(id ? +id : undefined);
  }
  @Get('standard-times') standardTimes(@Query('routingId') id?: string) {
    return this.service.standardTimes(id ? +id : undefined);
  }
  @Get('materials') materials(@Query('routingId') id?: string) {
    return this.service.materials(id ? +id : undefined);
  }
  @Get('outputs') outputs(@Query('routingId') id?: string) {
    return this.service.outputs(id ? +id : undefined);
  }
  @Get('checkpoints') checkpoints(@Query('routingId') id?: string) {
    return this.service.checkpoints(id ? +id : undefined);
  }
  @Get('instructions') instructions(@Query('routingId') id?: string) {
    return this.service.instructions(id ? +id : undefined);
  }
  @Get('revisions') revisions(@Query('routingId') id?: string) {
    return this.service.revisions(id ? +id : undefined);
  }

  // ── Per-tab writes ─────────────────────────────────────────
  // Each tab of the module adds its own rows, so each has its own endpoints.
  // Declared before the routing's `:id` routes so a path like
  // `materials/12` is never read as a routing id.
  @Post('operations') createOperation(@Body() b: any) {
    return this.detail.createOperation(b);
  }
  @Patch('operations/:id') updateOperation(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateOperation(+id, b);
  }
  @Delete('operations/:id') removeOperation(@Param('id') id: string) {
    return this.detail.removeOperation(+id);
  }

  @Post('relations') createRelation(@Body() b: any) {
    return this.detail.createRelation(b);
  }
  @Patch('relations/:id') updateRelation(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateRelation(+id, b);
  }
  @Delete('relations/:id') removeRelation(@Param('id') id: string) {
    return this.detail.removeRelation(+id);
  }

  @Post('resources') createResource(@Body() b: any) {
    return this.detail.createResource(b);
  }
  @Patch('resources/:id') updateResource(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateResource(+id, b);
  }
  @Delete('resources/:id') removeResource(@Param('id') id: string) {
    return this.detail.removeResource(+id);
  }

  @Post('standard-times') createStandardTime(@Body() b: any) {
    return this.detail.createStandardTime(b);
  }
  @Patch('standard-times/:id') updateStandardTime(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateStandardTime(+id, b);
  }
  @Delete('standard-times/:id') removeStandardTime(@Param('id') id: string) {
    return this.detail.removeStandardTime(+id);
  }

  @Post('materials') createMaterial(@Body() b: any) {
    return this.detail.createMaterial(b);
  }
  @Patch('materials/:id') updateMaterial(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateMaterial(+id, b);
  }
  @Delete('materials/:id') removeMaterial(@Param('id') id: string) {
    return this.detail.removeMaterial(+id);
  }

  @Post('outputs') createOutput(@Body() b: any) {
    return this.detail.createOutput(b);
  }
  @Patch('outputs/:id') updateOutput(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateOutput(+id, b);
  }
  @Delete('outputs/:id') removeOutput(@Param('id') id: string) {
    return this.detail.removeOutput(+id);
  }

  @Post('checkpoints') createCheckpoint(@Body() b: any) {
    return this.detail.createCheckpoint(b);
  }
  @Patch('checkpoints/:id') updateCheckpoint(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateCheckpoint(+id, b);
  }
  @Delete('checkpoints/:id') removeCheckpoint(@Param('id') id: string) {
    return this.detail.removeCheckpoint(+id);
  }

  @Post('instructions') createInstruction(@Body() b: any) {
    return this.detail.createInstruction(b);
  }
  @Patch('instructions/:id') updateInstruction(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateInstruction(+id, b);
  }
  @Delete('instructions/:id') removeInstruction(@Param('id') id: string) {
    return this.detail.removeInstruction(+id);
  }

  @Post('revisions') createRevision(@Body() b: any) {
    return this.detail.createRevision(b);
  }
  @Patch('revisions/:id') updateRevision(@Param('id') id: string, @Body() b: any) {
    return this.detail.updateRevision(+id, b);
  }
  @Delete('revisions/:id') removeRevision(@Param('id') id: string) {
    return this.detail.removeRevision(+id);
  }

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: any) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: any) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
