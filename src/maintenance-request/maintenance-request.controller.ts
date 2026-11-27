import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { MaintenanceRequestService } from './maintenance-request.service';
import * as V from './maintenance-request.options';

// Maintenance requests and everything recorded against them. Each record type
// has the list / add / edit / delete shape the generic table expects.
@Controller('maintenance-requests')
export class MaintenanceRequestController {
  constructor(private readonly service: MaintenanceRequestService) {}

  @Get('vocabulary') vocabulary() {
    return V;
  }
  @Get('options/:kind') options(@Param('kind') kind: string) {
    return this.service.options(kind);
  }
  @Get('history') history() {
    return this.service.history();
  }

  @Get('assessments') assessments() {
    return this.service.assessments();
  }
  @Post('assessments') createAssessment(@Body() b: any) {
    return this.service.createAssessment(b);
  }
  @Get('triages') triages() {
    return this.service.triages();
  }
  @Post('triages') createTriage(@Body() b: any) {
    return this.service.createTriage(b);
  }
  @Get('duplicates') duplicates() {
    return this.service.duplicates();
  }
  @Post('duplicates') createDuplicate(@Body() b: any) {
    return this.service.createDuplicate(b);
  }
  @Get('troubleshooting') troubleshooting() {
    return this.service.troubleshooting();
  }
  @Post('troubleshooting') createTroubleshooting(@Body() b: any) {
    return this.service.createTroubleshooting(b);
  }
  @Get('attachments') attachments() {
    return this.service.attachments();
  }
  @Get('containments') containments() {
    return this.service.containments();
  }
  @Post('containments') createContainment(@Body() b: any) {
    return this.service.createContainment(b);
  }
  @Patch('containments/:id') updateContainment(@Param('id') id: string, @Body() b: any) {
    return this.service.updateContainment(+id, b);
  }
  @Get('assignments') assignments() {
    return this.service.assignments();
  }
  @Post('assignments') createAssignment(@Body() b: any) {
    return this.service.createAssignment(b);
  }
  @Post('assignments/:id/start') start(@Param('id') id: string, @Body() b: any) {
    return this.service.progressAssignment(+id, 'start', b?.by);
  }
  @Post('assignments/:id/complete') complete(@Param('id') id: string, @Body() b: any) {
    return this.service.progressAssignment(+id, 'complete', b?.by);
  }
  @Get('escalations') escalations() {
    return this.service.escalations();
  }
  @Post('escalations') createEscalation(@Body() b: any) {
    return this.service.createEscalation(b);
  }
  @Post('escalations/:id/resolve') resolveEscalation(@Param('id') id: string) {
    return this.service.resolveEscalation(+id);
  }
  @Delete(':kind/:id') remove(@Param('kind') kind: string, @Param('id') id: string) {
    return kind === 'requests' ? this.service.removeRequest(+id) : this.service.remove(kind, +id);
  }

  // Requests last: their `:id` routes would otherwise swallow the paths above.
  @Get() requests() {
    return this.service.requests();
  }
  @Post() createRequest(@Body() b: any) {
    return this.service.createRequest(b);
  }
  @Patch(':id') updateRequest(@Param('id') id: string, @Body() b: any) {
    return this.service.updateRequest(+id, b);
  }
  @Delete(':id') removeRequest(@Param('id') id: string) {
    return this.service.removeRequest(+id);
  }
}
