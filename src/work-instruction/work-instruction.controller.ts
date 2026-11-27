import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { WorkInstructionService } from './work-instruction.service';

// Work Instruction. Each tab reads its own flat list, narrowed by
// `?instructionId=` when one is selected — the tabs below Overview are all
// "show me this instruction's ...".
@Controller('work-instructions')
export class WorkInstructionController {
  constructor(private readonly service: WorkInstructionService) {}

  // Declared before `:id` so these are not swallowed by it.
  @Get('steps') steps(@Query('instructionId') id?: string) {
    return this.service.steps(id ? +id : undefined);
  }
  @Get('safety') safety(@Query('instructionId') id?: string) {
    return this.service.safety(id ? +id : undefined);
  }
  @Get('resources') resources(@Query('instructionId') id?: string) {
    return this.service.resources(id ? +id : undefined);
  }
  @Get('trainings') trainings(@Query('instructionId') id?: string) {
    return this.service.trainings(id ? +id : undefined);
  }
  @Get('assignments') assignments(@Query('instructionId') id?: string) {
    return this.service.assignments(id ? +id : undefined);
  }
  @Get('revisions') revisions(@Query('instructionId') id?: string) {
    return this.service.revisions(id ? +id : undefined);
  }
  @Get('events') events(@Query('instructionId') id?: string) {
    return this.service.events(id ? +id : undefined);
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
