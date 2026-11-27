import { Controller, Get, Post, Patch, Delete, Body, Param , Query } from '@nestjs/common';
import { CostingService } from './costing.service';
import { PricingService } from './pricing.service';

// Cost & Pricing Management. One controller for the whole module: the resources
// are many but each is a plain list with the same four verbs, so splitting them
// across files would be more navigation than it saves.
@Controller('costing')
export class CostingController {
  constructor(
    private readonly costing: CostingService,
    private readonly pricing: PricingService,
  ) {}

  // ── Costing Overview ───────────────────────────────────────
  // What a part costs today. Read by the Bill of Material when a component
  // is picked, so the BOM does not have to know how costing is structured.
  @Get('current-cost') currentCost(
    @Query('materialId') materialId?: string,
    @Query('productId') productId?: string,
  ) {
    return this.costing.currentCost(
      materialId ? +materialId : undefined,
      productId ? +productId : undefined,
    );
  }

  @Get('overview') overview() {
    return this.pricing.overview();
  }

  // ── Cost Components ────────────────────────────────────────
  @Get('components') components() {
    return this.costing.components();
  }
  @Post('components') createComponent(@Body() b: any) {
    return this.costing.createComponent(b);
  }
  @Patch('components/:id') updateComponent(@Param('id') id: string, @Body() b: any) {
    return this.costing.updateComponent(+id, b);
  }
  @Delete('components/:id') removeComponent(@Param('id') id: string) {
    return this.costing.removeComponent(+id);
  }

  // ── Material & Purchase Cost ───────────────────────────────
  @Get('material-costs') materialCosts() {
    return this.costing.materialCosts();
  }
  @Post('material-costs') createMaterialCost(@Body() b: any) {
    return this.costing.createMaterialCost(b);
  }
  @Patch('material-costs/:id') updateMaterialCost(@Param('id') id: string, @Body() b: any) {
    return this.costing.updateMaterialCost(+id, b);
  }
  @Delete('material-costs/:id') removeMaterialCost(@Param('id') id: string) {
    return this.costing.removeMaterialCost(+id);
  }

  @Get('supplier-costs') supplierCosts() {
    return this.costing.supplierCosts();
  }
  @Post('supplier-costs') createSupplierCost(@Body() b: any) {
    return this.costing.createSupplierCost(b);
  }
  @Patch('supplier-costs/:id') updateSupplierCost(@Param('id') id: string, @Body() b: any) {
    return this.costing.updateSupplierCost(+id, b);
  }
  @Delete('supplier-costs/:id') removeSupplierCost(@Param('id') id: string) {
    return this.costing.removeSupplierCost(+id);
  }

  // Read-only: rows are written by the cost writes above, never posted.
  @Get('cost-changes') costChanges() {
    return this.costing.costChanges();
  }

  // ── Production Costing ─────────────────────────────────────
  @Get('labour-costs') labourCosts() {
    return this.costing.labourCosts();
  }
  @Post('labour-costs') createLabourCost(@Body() b: any) {
    return this.costing.createLabourCost(b);
  }
  @Patch('labour-costs/:id') updateLabourCost(@Param('id') id: string, @Body() b: any) {
    return this.costing.updateLabourCost(+id, b);
  }
  @Delete('labour-costs/:id') removeLabourCost(@Param('id') id: string) {
    return this.costing.removeLabourCost(+id);
  }

  @Get('machine-costs') machineCosts() {
    return this.costing.machineCosts();
  }
  @Post('machine-costs') createMachineCost(@Body() b: any) {
    return this.costing.createMachineCost(b);
  }
  @Patch('machine-costs/:id') updateMachineCost(@Param('id') id: string, @Body() b: any) {
    return this.costing.updateMachineCost(+id, b);
  }
  @Delete('machine-costs/:id') removeMachineCost(@Param('id') id: string) {
    return this.costing.removeMachineCost(+id);
  }

  @Get('process-costs') processCosts() {
    return this.costing.processCosts();
  }
  @Post('process-costs') createProcessCost(@Body() b: any) {
    return this.costing.createProcessCost(b);
  }
  @Patch('process-costs/:id') updateProcessCost(@Param('id') id: string, @Body() b: any) {
    return this.costing.updateProcessCost(+id, b);
  }
  @Delete('process-costs/:id') removeProcessCost(@Param('id') id: string) {
    return this.costing.removeProcessCost(+id);
  }

  @Get('overhead-costs') overheadCosts() {
    return this.costing.overheadCosts();
  }
  @Post('overhead-costs') createOverheadCost(@Body() b: any) {
    return this.costing.createOverheadCost(b);
  }
  @Patch('overhead-costs/:id') updateOverheadCost(@Param('id') id: string, @Body() b: any) {
    return this.costing.updateOverheadCost(+id, b);
  }
  @Delete('overhead-costs/:id') removeOverheadCost(@Param('id') id: string) {
    return this.costing.removeOverheadCost(+id);
  }

  // ── Product Costing ────────────────────────────────────────
  @Get('cost-sheets') costSheets() {
    return this.pricing.costSheets();
  }
  @Get('cost-sheets/:id') costSheet(@Param('id') id: string) {
    return this.pricing.costSheet(+id);
  }
  @Post('cost-sheets') createCostSheet(@Body() b: any) {
    return this.pricing.createCostSheet(b);
  }
  @Patch('cost-sheets/:id') updateCostSheet(@Param('id') id: string, @Body() b: any) {
    return this.pricing.updateCostSheet(+id, b);
  }
  @Delete('cost-sheets/:id') removeCostSheet(@Param('id') id: string) {
    return this.pricing.removeCostSheet(+id);
  }

  @Get('cost-events') costEvents() {
    return this.pricing.costEvents();
  }

  // ── Selling Price Management ───────────────────────────────
  @Get('price-lists') priceLists() {
    return this.pricing.priceLists();
  }
  @Post('price-lists') createPriceList(@Body() b: any) {
    return this.pricing.createPriceList(b);
  }
  @Patch('price-lists/:id') updatePriceList(@Param('id') id: string, @Body() b: any) {
    return this.pricing.updatePriceList(+id, b);
  }
  @Delete('price-lists/:id') removePriceList(@Param('id') id: string) {
    return this.pricing.removePriceList(+id);
  }

  @Get('product-prices') productPrices() {
    return this.pricing.productPrices();
  }
  @Post('product-prices') createProductPrice(@Body() b: any) {
    return this.pricing.createProductPrice(b);
  }
  @Patch('product-prices/:id') updateProductPrice(@Param('id') id: string, @Body() b: any) {
    return this.pricing.updateProductPrice(+id, b);
  }
  @Delete('product-prices/:id') removeProductPrice(@Param('id') id: string) {
    return this.pricing.removeProductPrice(+id);
  }

  @Get('customer-prices') customerPrices() {
    return this.pricing.customerPrices();
  }
  @Post('customer-prices') createCustomerPrice(@Body() b: any) {
    return this.pricing.createCustomerPrice(b);
  }
  @Patch('customer-prices/:id') updateCustomerPrice(@Param('id') id: string, @Body() b: any) {
    return this.pricing.updateCustomerPrice(+id, b);
  }
  @Delete('customer-prices/:id') removeCustomerPrice(@Param('id') id: string) {
    return this.pricing.removeCustomerPrice(+id);
  }

  @Get('price-changes') priceChanges() {
    return this.pricing.priceChanges();
  }
}
