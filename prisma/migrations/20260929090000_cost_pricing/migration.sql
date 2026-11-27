-- Cost & Pricing Management.
-- Purely additive: 15 new tables, no change to any existing one. Every link
-- is a foreign key to a master that already exists (materials, partners,
-- equipment, organization units, products, units of measure), so nothing here
-- re-enters data another module already owns.

-- CreateTable
CREATE TABLE `cost_components` (
    `cost_component_id` INTEGER NOT NULL AUTO_INCREMENT,
    `cost_code` VARCHAR(30) NOT NULL,
    `cost_name` VARCHAR(120) NOT NULL,
    `cost_category` VARCHAR(60) NOT NULL,
    `description` TEXT NULL,
    `calculation_method` VARCHAR(60) NOT NULL,
    `allocation_basis` VARCHAR(60) NULL,
    `default_rate` DECIMAL(18, 4) NULL,
    `currency` VARCHAR(10) NULL,
    `uom_id` INTEGER NULL,
    `percentage_base` VARCHAR(60) NULL,
    `percentage_value` DECIMAL(9, 4) NULL,
    `formula` TEXT NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `cost_components_cost_code_key`(`cost_code`),
    PRIMARY KEY (`cost_component_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_costs` (
    `material_cost_id` INTEGER NOT NULL AUTO_INCREMENT,
    `material_id` INTEGER NOT NULL,
    `cost_type` VARCHAR(40) NOT NULL,
    `cost_amount` DECIMAL(18, 4) NOT NULL,
    `cost_uom_id` INTEGER NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `supplier_id` INTEGER NULL,
    `source` VARCHAR(40) NULL,
    `reference_number` VARCHAR(60) NULL,
    `remarks` TEXT NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `material_costs_material_id_idx`(`material_id`),
    INDEX `material_costs_supplier_id_idx`(`supplier_id`),
    PRIMARY KEY (`material_cost_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_costs` (
    `supplier_cost_id` INTEGER NOT NULL AUTO_INCREMENT,
    `supplier_id` INTEGER NOT NULL,
    `material_id` INTEGER NOT NULL,
    `supplier_material_code` VARCHAR(60) NULL,
    `unit_cost` DECIMAL(18, 4) NOT NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `purchase_uom_id` INTEGER NULL,
    `moq` DECIMAL(18, 4) NULL,
    `lead_time_days` INTEGER NULL,
    `preferred` BOOLEAN NOT NULL DEFAULT false,
    `source` VARCHAR(40) NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `supplier_costs_supplier_id_idx`(`supplier_id`),
    INDEX `supplier_costs_material_id_idx`(`material_id`),
    PRIMARY KEY (`supplier_cost_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cost_changes` (
    `cost_change_id` INTEGER NOT NULL AUTO_INCREMENT,
    `material_id` INTEGER NOT NULL,
    `cost_type` VARCHAR(40) NOT NULL,
    `supplier_id` INTEGER NULL,
    `previous_cost` DECIMAL(18, 4) NULL,
    `new_cost` DECIMAL(18, 4) NOT NULL,
    `variance` DECIMAL(18, 4) NULL,
    `variance_percent` DECIMAL(9, 4) NULL,
    `uom_id` INTEGER NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `source` VARCHAR(40) NULL,
    `reference_number` VARCHAR(60) NULL,
    `changed_by` VARCHAR(100) NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'In Use',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cost_changes_material_id_idx`(`material_id`),
    PRIMARY KEY (`cost_change_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `labour_costs` (
    `labour_cost_id` INTEGER NOT NULL AUTO_INCREMENT,
    `labour_rate_code` VARCHAR(30) NOT NULL,
    `role_skill` VARCHAR(120) NOT NULL,
    `plant_id` INTEGER NULL,
    `rate_type` VARCHAR(40) NOT NULL,
    `standard_rate` DECIMAL(18, 4) NOT NULL,
    `overtime_rate` DECIMAL(18, 4) NULL,
    `weekend_rate` DECIMAL(18, 4) NULL,
    `holiday_rate` DECIMAL(18, 4) NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `rate_uom_id` INTEGER NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `labour_costs_labour_rate_code_key`(`labour_rate_code`),
    PRIMARY KEY (`labour_cost_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `machine_costs` (
    `machine_cost_id` INTEGER NOT NULL AUTO_INCREMENT,
    `equipment_id` INTEGER NOT NULL,
    `work_center_id` INTEGER NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `rate_uom_id` INTEGER NULL,
    `depreciation_rate` DECIMAL(18, 4) NULL,
    `energy_rate` DECIMAL(18, 4) NULL,
    `maintenance_rate` DECIMAL(18, 4) NULL,
    `tooling_rate` DECIMAL(18, 4) NULL,
    `operator_allocation` DECIMAL(18, 4) NULL,
    `other_rate` DECIMAL(18, 4) NULL,
    `total_rate` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `machine_costs_equipment_id_idx`(`equipment_id`),
    PRIMARY KEY (`machine_cost_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `process_costs` (
    `process_cost_id` INTEGER NOT NULL AUTO_INCREMENT,
    `process_code` VARCHAR(30) NOT NULL,
    `process_name` VARCHAR(120) NOT NULL,
    `work_center_id` INTEGER NULL,
    `external` BOOLEAN NOT NULL DEFAULT false,
    `costing_method` VARCHAR(40) NOT NULL,
    `setup_cost` DECIMAL(18, 4) NULL,
    `run_rate` DECIMAL(18, 4) NOT NULL,
    `cost_uom_id` INTEGER NULL,
    `minimum_charge` DECIMAL(18, 4) NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `subcontractor_id` INTEGER NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `process_costs_process_code_key`(`process_code`),
    PRIMARY KEY (`process_cost_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `overhead_costs` (
    `overhead_cost_id` INTEGER NOT NULL AUTO_INCREMENT,
    `overhead_code` VARCHAR(30) NOT NULL,
    `overhead_name` VARCHAR(120) NOT NULL,
    `overhead_type` VARCHAR(40) NOT NULL,
    `allocation_basis` VARCHAR(60) NOT NULL,
    `rate` DECIMAL(18, 4) NOT NULL,
    `rate_type` VARCHAR(40) NOT NULL,
    `cost_uom_id` INTEGER NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `plant_id` INTEGER NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `overhead_costs_overhead_code_key`(`overhead_code`),
    PRIMARY KEY (`overhead_cost_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_cost_sheets` (
    `cost_sheet_id` INTEGER NOT NULL AUTO_INCREMENT,
    `cost_sheet_no` VARCHAR(40) NOT NULL,
    `product_id` INTEGER NOT NULL,
    `plant_id` INTEGER NULL,
    `cost_type` VARCHAR(40) NOT NULL,
    `cost_version` VARCHAR(40) NOT NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `costing_quantity` DECIMAL(18, 4) NOT NULL DEFAULT 1,
    `costing_uom_id` INTEGER NULL,
    `product_revision` VARCHAR(30) NULL,
    `bom_revision` VARCHAR(30) NULL,
    `routing_revision` VARCHAR(30) NULL,
    `batch_size` DECIMAL(18, 4) NULL,
    `yield_percentage` DECIMAL(9, 4) NULL,
    `scrap_allowance` DECIMAL(9, 4) NULL,
    `material_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `labour_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `machine_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `process_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `subcontract_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `overhead_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `packaging_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `scrap_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `other_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `total_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `unit_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `approval_status` VARCHAR(40) NULL,
    `approved_by` VARCHAR(100) NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Draft',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_cost_sheets_cost_sheet_no_key`(`cost_sheet_no`),
    INDEX `product_cost_sheets_product_id_idx`(`product_id`),
    UNIQUE INDEX `product_cost_sheets_product_id_cost_version_key`(`product_id`, `cost_version`),
    PRIMARY KEY (`cost_sheet_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_cost_lines` (
    `cost_line_id` INTEGER NOT NULL AUTO_INCREMENT,
    `cost_sheet_id` INTEGER NOT NULL,
    `section` VARCHAR(20) NOT NULL,
    `material_id` INTEGER NULL,
    `description` VARCHAR(160) NOT NULL,
    `bom_quantity` DECIMAL(18, 6) NULL,
    `scrap_percent` DECIMAL(9, 4) NULL,
    `required_quantity` DECIMAL(18, 6) NULL,
    `unit_cost` DECIMAL(18, 4) NULL,
    `uom_id` INTEGER NULL,
    `setup_time` DECIMAL(18, 4) NULL,
    `run_time` DECIMAL(18, 4) NULL,
    `line_labour_cost` DECIMAL(18, 4) NULL,
    `line_machine_cost` DECIMAL(18, 4) NULL,
    `line_process_cost` DECIMAL(18, 4) NULL,
    `cost_component_id` INTEGER NULL,
    `extended_cost` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `overridden` BOOLEAN NOT NULL DEFAULT false,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `product_cost_lines_cost_sheet_id_idx`(`cost_sheet_id`),
    PRIMARY KEY (`cost_line_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_cost_events` (
    `cost_event_id` INTEGER NOT NULL AUTO_INCREMENT,
    `cost_sheet_id` INTEGER NOT NULL,
    `occurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `action` VARCHAR(60) NOT NULL,
    `previous_value` VARCHAR(160) NULL,
    `new_value` VARCHAR(160) NULL,
    `reason` VARCHAR(200) NULL,
    `changed_by` VARCHAR(100) NULL,

    INDEX `product_cost_events_cost_sheet_id_idx`(`cost_sheet_id`),
    PRIMARY KEY (`cost_event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `price_lists` (
    `price_list_id` INTEGER NOT NULL AUTO_INCREMENT,
    `price_list_code` VARCHAR(30) NOT NULL,
    `price_list_name` VARCHAR(120) NOT NULL,
    `price_list_type` VARCHAR(40) NOT NULL,
    `description` TEXT NULL,
    `customer_type` VARCHAR(40) NULL,
    `region` VARCHAR(60) NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `price_uom_id` INTEGER NULL,
    `price_basis` VARCHAR(40) NOT NULL,
    `default_margin` DECIMAL(9, 4) NULL,
    `default_markup` DECIMAL(9, 4) NULL,
    `minimum_margin` DECIMAL(9, 4) NULL,
    `maximum_discount` DECIMAL(9, 4) NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `price_lists_price_list_code_key`(`price_list_code`),
    PRIMARY KEY (`price_list_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_prices` (
    `product_price_id` INTEGER NOT NULL AUTO_INCREMENT,
    `price_list_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `product_revision` VARCHAR(30) NULL,
    `price_uom_id` INTEGER NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `cost_sheet_id` INTEGER NULL,
    `price_basis` VARCHAR(40) NOT NULL,
    `margin_percent` DECIMAL(9, 4) NULL,
    `markup_percent` DECIMAL(9, 4) NULL,
    `calculated_price` DECIMAL(18, 4) NULL,
    `selling_price` DECIMAL(18, 4) NOT NULL,
    `minimum_selling_price` DECIMAL(18, 4) NULL,
    `maximum_discount` DECIMAL(9, 4) NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_prices_product_id_idx`(`product_id`),
    UNIQUE INDEX `product_prices_price_list_id_product_id_key`(`price_list_id`, `product_id`),
    PRIMARY KEY (`product_price_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_prices` (
    `customer_price_id` INTEGER NOT NULL AUTO_INCREMENT,
    `partner_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `price_list_id` INTEGER NULL,
    `price_uom_id` INTEGER NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `pricing_method` VARCHAR(40) NOT NULL,
    `discount_percent` DECIMAL(9, 4) NULL,
    `customer_price` DECIMAL(18, 4) NOT NULL,
    `customer_margin` DECIMAL(9, 4) NULL,
    `min_order_quantity` DECIMAL(18, 4) NULL,
    `max_order_quantity` DECIMAL(18, 4) NULL,
    `contract_reference` VARCHAR(60) NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_prices_product_id_idx`(`product_id`),
    UNIQUE INDEX `customer_prices_partner_id_product_id_key`(`partner_id`, `product_id`),
    PRIMARY KEY (`customer_price_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `price_changes` (
    `price_change_id` INTEGER NOT NULL AUTO_INCREMENT,
    `effective_date` DATE NOT NULL,
    `price_type` VARCHAR(40) NOT NULL,
    `price_list_id` INTEGER NULL,
    `product_id` INTEGER NOT NULL,
    `partner_id` INTEGER NULL,
    `previous_price` DECIMAL(18, 4) NULL,
    `new_price` DECIMAL(18, 4) NOT NULL,
    `variance` DECIMAL(18, 4) NULL,
    `variance_percent` DECIMAL(9, 4) NULL,
    `uom_id` INTEGER NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `reason` VARCHAR(160) NULL,
    `changed_by` VARCHAR(100) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Current',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `price_changes_product_id_idx`(`product_id`),
    PRIMARY KEY (`price_change_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `cost_components` ADD CONSTRAINT `cost_components_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_costs` ADD CONSTRAINT `material_costs_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_costs` ADD CONSTRAINT `material_costs_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_costs` ADD CONSTRAINT `material_costs_cost_uom_id_fkey` FOREIGN KEY (`cost_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_costs` ADD CONSTRAINT `supplier_costs_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_costs` ADD CONSTRAINT `supplier_costs_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_costs` ADD CONSTRAINT `supplier_costs_purchase_uom_id_fkey` FOREIGN KEY (`purchase_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cost_changes` ADD CONSTRAINT `cost_changes_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cost_changes` ADD CONSTRAINT `cost_changes_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cost_changes` ADD CONSTRAINT `cost_changes_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `labour_costs` ADD CONSTRAINT `labour_costs_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `labour_costs` ADD CONSTRAINT `labour_costs_rate_uom_id_fkey` FOREIGN KEY (`rate_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `machine_costs` ADD CONSTRAINT `machine_costs_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `machine_costs` ADD CONSTRAINT `machine_costs_work_center_id_fkey` FOREIGN KEY (`work_center_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `machine_costs` ADD CONSTRAINT `machine_costs_rate_uom_id_fkey` FOREIGN KEY (`rate_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_costs` ADD CONSTRAINT `process_costs_work_center_id_fkey` FOREIGN KEY (`work_center_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_costs` ADD CONSTRAINT `process_costs_subcontractor_id_fkey` FOREIGN KEY (`subcontractor_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_costs` ADD CONSTRAINT `process_costs_cost_uom_id_fkey` FOREIGN KEY (`cost_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `overhead_costs` ADD CONSTRAINT `overhead_costs_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `overhead_costs` ADD CONSTRAINT `overhead_costs_cost_uom_id_fkey` FOREIGN KEY (`cost_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_cost_sheets` ADD CONSTRAINT `product_cost_sheets_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_cost_sheets` ADD CONSTRAINT `product_cost_sheets_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_cost_sheets` ADD CONSTRAINT `product_cost_sheets_costing_uom_id_fkey` FOREIGN KEY (`costing_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_cost_lines` ADD CONSTRAINT `product_cost_lines_cost_sheet_id_fkey` FOREIGN KEY (`cost_sheet_id`) REFERENCES `product_cost_sheets`(`cost_sheet_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_cost_lines` ADD CONSTRAINT `product_cost_lines_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_cost_lines` ADD CONSTRAINT `product_cost_lines_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_cost_events` ADD CONSTRAINT `product_cost_events_cost_sheet_id_fkey` FOREIGN KEY (`cost_sheet_id`) REFERENCES `product_cost_sheets`(`cost_sheet_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_lists` ADD CONSTRAINT `price_lists_price_uom_id_fkey` FOREIGN KEY (`price_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_price_list_id_fkey` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`price_list_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_cost_sheet_id_fkey` FOREIGN KEY (`cost_sheet_id`) REFERENCES `product_cost_sheets`(`cost_sheet_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_price_uom_id_fkey` FOREIGN KEY (`price_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_prices` ADD CONSTRAINT `customer_prices_partner_id_fkey` FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_prices` ADD CONSTRAINT `customer_prices_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_prices` ADD CONSTRAINT `customer_prices_price_list_id_fkey` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`price_list_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_prices` ADD CONSTRAINT `customer_prices_price_uom_id_fkey` FOREIGN KEY (`price_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_changes` ADD CONSTRAINT `price_changes_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_changes` ADD CONSTRAINT `price_changes_partner_id_fkey` FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_changes` ADD CONSTRAINT `price_changes_price_list_id_fkey` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`price_list_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_changes` ADD CONSTRAINT `price_changes_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

