import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { CapacityService } from './capacity.service';
import { ScheduleConflictService } from './schedule-conflict.service';

// Capacity & Scheduling, under Planning. Each tab reads and writes its own
// list; the computed tabs take ?from=&to= (YYYY-MM-DD) and suggest a window
// when none is given.
@Controller('capacity')
export class CapacityController {
  constructor(
    private readonly service: CapacityService,
    private readonly conflicts: ScheduleConflictService,
  ) {}

  @Get('window') window(@Query('from') f?: string, @Query('to') t?: string) {
    return this.service.window(f, t);
  }

  // ── Capacity ───────────────────────────────────────────────
  @Get('resources') resources() {
    return this.service.resources();
  }
  @Post('resources') createResource(@Body() b: any) {
    return this.service.createResource(b);
  }
  @Patch('resources/:id') updateResource(@Param('id') id: string, @Body() b: any) {
    return this.service.updateResource(+id, b);
  }
  @Delete('resources/:id') removeResource(@Param('id') id: string) {
    return this.service.removeResource(+id);
  }

  @Get('calendars') calendars() {
    return this.service.calendars();
  }
  @Post('calendars') createCalendar(@Body() b: any) {
    return this.service.createCalendar(b);
  }
  @Patch('calendars/:id') updateCalendar(@Param('id') id: string, @Body() b: any) {
    return this.service.updateCalendar(+id, b);
  }
  @Delete('calendars/:id') removeCalendar(@Param('id') id: string) {
    return this.service.removeCalendar(+id);
  }

  @Get('availability') availability(@Query('from') f?: string, @Query('to') t?: string) {
    return this.service.availability(f, t);
  }

  // ── Requirement & load ─────────────────────────────────────
  @Get('requirements') requirements() {
    return this.service.requirements();
  }
  @Get('load') load(@Query('from') f?: string, @Query('to') t?: string) {
    return this.service.load(f, t);
  }
  @Get('bottlenecks') bottlenecks(@Query('from') f?: string, @Query('to') t?: string) {
    return this.service.bottlenecks(f, t);
  }

  // ── Scheduling rules ───────────────────────────────────────
  @Get('rules') rules() {
    return this.service.rules();
  }
  @Get('rule-settings') ruleSettings() {
    return this.service.ruleSettings();
  }
  @Post('rules') createRule(@Body() b: any) {
    return this.service.createRule(b);
  }
  @Patch('rules/:id') updateRule(@Param('id') id: string, @Body() b: any) {
    return this.service.updateRule(+id, b);
  }
  @Delete('rules/:id') removeRule(@Param('id') id: string) {
    return this.service.removeRule(+id);
  }

  // ── Schedules ──────────────────────────────────────────────
  @Get('schedules') schedules() {
    return this.service.schedules();
  }
  @Get('schedules/next-number') nextScheduleNo() {
    return this.service.nextScheduleNo();
  }
  @Get('schedulable') schedulable(@Query('plantId') p: string, @Query('start') s: string, @Query('end') e: string) {
    return this.service.schedulable(+p, s, e);
  }
  @Post('schedules/preview') preview(@Body() b: any) {
    return this.service.preview(b);
  }
  @Post('schedules') createSchedule(@Body() b: any) {
    return this.service.createSchedule(b);
  }
  @Patch('schedules/:id') updateSchedule(@Param('id') id: string, @Body() b: any) {
    return this.service.updateSchedule(+id, b);
  }
  @Post('schedules/:id/status') scheduleStatus(@Param('id') id: string, @Body() b: any) {
    return this.service.changeScheduleStatus(+id, b.status);
  }
  @Post('schedules/:id/detect') detect(@Param('id') id: string) {
    return this.service.detect(+id);
  }
  @Delete('schedules/:id') removeSchedule(@Param('id') id: string) {
    return this.service.removeSchedule(+id);
  }
  @Get('items') items(@Query('scheduleId') s?: string) {
    return this.service.items(s ? +s : undefined);
  }
  @Get('board') board(@Query('date') d?: string) {
    return this.service.board(d);
  }

  // ── Conflicts & history ────────────────────────────────────
  @Get('conflicts') conflictList() {
    return this.service.conflictList();
  }
  @Get('conflicts/:id/eligible') eligible(@Param('id') id: string) {
    return this.conflicts.eligible(+id);
  }
  @Post('conflicts/:id/reschedule') reschedule(@Param('id') id: string, @Body() b: any) {
    return this.conflicts.reschedule(+id, b);
  }
  @Post('conflicts/:id/reassign') reassign(@Param('id') id: string, @Body() b: any) {
    return this.conflicts.reassign(+id, b);
  }
  @Post('conflicts/:id/split') split(@Param('id') id: string, @Body() b: any) {
    return this.conflicts.split(+id, b);
  }
  @Post('conflicts/:id/ignore') ignore(@Param('id') id: string, @Body() b: any) {
    return this.conflicts.ignore(+id, b);
  }
  @Get('history') history() {
    return this.service.history();
  }
}
