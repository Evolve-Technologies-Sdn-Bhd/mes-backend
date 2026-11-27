import { Controller, Get, Post, Patch, Put, Delete, Body, Param } from '@nestjs/common';
import { RolesService, PermissionRow } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Post()
  create(@Body() body: { roleName: string }) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: { roleName?: string }) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }

  // ── Permissions (matrix) ──────────────────────────
  @Get(':id/permissions')
  getPermissions(@Param('id') id: string) {
    return this.service.getPermissions(+id);
  }

  @Put(':id/permissions')
  setPermissions(
    @Param('id') id: string,
    @Body() body: { permissions: PermissionRow[] } | PermissionRow[],
  ) {
    const permissions = Array.isArray(body) ? body : body.permissions;
    return this.service.setPermissions(+id, permissions ?? []);
  }
}
