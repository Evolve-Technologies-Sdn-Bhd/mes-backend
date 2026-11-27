import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { RecipeService } from './recipe.service';

// Recipe Management. Each tab reads its own flat list, narrowed by
// `?recipeId=` — the tabs below Recipe Master are all "show me this recipe's …".
@Controller('recipes')
export class RecipeController {
  constructor(private readonly service: RecipeService) {}

  // Declared before `:id` so these are not swallowed by it.
  @Get('ingredients') ingredients(@Query('recipeId') id?: string) {
    return this.service.ingredients(id ? +id : undefined);
  }
  @Get('process-steps') processSteps(@Query('recipeId') id?: string) {
    return this.service.processSteps(id ? +id : undefined);
  }
  @Get('parameters') parameters(@Query('recipeId') id?: string) {
    return this.service.parameters(id ? +id : undefined);
  }
  @Get('revisions') revisions(@Query('recipeId') id?: string) {
    return this.service.revisions(id ? +id : undefined);
  }
  @Get('events') events(@Query('recipeId') id?: string) {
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
