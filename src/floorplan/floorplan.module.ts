import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Module,
} from "@nestjs/common";
import { FloorPlanService, FloorPlanDto } from './floorplan.service';
import { PrismaService } from '../prisma.service';

@Controller('floorplans')
export class FloorPlanController {
  constructor(private readonly service: FloorPlanService) {}

  @Get()
  list() {
    return this.service.list();
  }

  // Declared before `:id` so it isn't swallowed by the single-plan route.
  @Get(":id/analysis")
  analysis(@Param("id") id: string, @Query("days") days?: string) {
    return this.service.analysis(+id, days ? +days : 30);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  create(@Body() body: FloorPlanDto) {
    return this.service.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: FloorPlanDto) {
    return this.service.update(+id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }
}

@Module({
  controllers: [FloorPlanController],
  providers: [FloorPlanService, PrismaService],
})
export class FloorPlanModule {}
