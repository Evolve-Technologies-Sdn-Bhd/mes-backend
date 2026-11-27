import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { NotificationsService, NotificationDto } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  findForUser(@Query('userId') userId: string) {
    return this.service.findForUser(+userId);
  }

  @Get('unread-count')
  unreadCount(@Query('userId') userId: string) {
    return this.service.unreadCount(+userId);
  }

  @Post()
  create(@Body() body: NotificationDto) {
    return this.service.create(body);
  }

  @Patch('read-all')
  markAllRead(@Query('userId') userId: string) {
    return this.service.markAllRead(+userId);
  }

  @Patch(':id/read')
  markRead(@Param('id') id: string) {
    return this.service.markRead(+id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}
