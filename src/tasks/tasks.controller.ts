import { Controller, Get, Query } from '@nestjs/common';
import { TasksService } from './tasks.service';

@Controller('tasks')
export class TasksController {
  constructor(private readonly service: TasksService) {}

  // Everything assigned to / owned by the given user across modules.
  @Get('mine')
  mine(@Query('userId') userId: string) {
    return this.service.mine(+userId);
  }

  // All active team members with their workload + current task.
  @Get('team')
  team() {
    return this.service.team();
  }
}
