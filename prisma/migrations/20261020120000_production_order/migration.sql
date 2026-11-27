-- CreateTable
CREATE TABLE `production_orders` (
    `production_order_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_no` VARCHAR(30) NOT NULL,
    `order_type` VARCHAR(30) NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `description` TEXT NULL,
    `product_id` INTEGER NOT NULL,
    `configuration_id` INTEGER NULL,
    `engineering_revision` VARCHAR(80) NULL,
    `bom_revision` VARCHAR(80) NULL,
    `routing_revision` VARCHAR(80) NULL,
    `recipe_revision` VARCHAR(80) NULL,
    `planned_qty` DECIMAL(14, 4) NOT NULL,
    `uom_id` INTEGER NOT NULL,
    `overproduction_pct` DECIMAL(6, 2) NOT NULL DEFAULT 0,
    `underproduction_pct` DECIMAL(6, 2) NOT NULL DEFAULT 0,
    `max_completion_qty` DECIMAL(14, 4) NULL,
    `min_completion_qty` DECIMAL(14, 4) NULL,
    `requested_start` DATETIME(3) NOT NULL,
    `requested_end` DATETIME(3) NOT NULL,
    `customer_required_date` DATE NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `production_orders_order_no_key`(`order_no`),
    INDEX `production_orders_product_id_idx`(`product_id`),
    INDEX `production_orders_configuration_id_idx`(`configuration_id`),
    PRIMARY KEY (`production_order_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `production_order_locations` (
    `po_location_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `plant_id` INTEGER NOT NULL,
    `area_id` INTEGER NOT NULL,
    `line_id` INTEGER NOT NULL,
    `is_preferred` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `production_order_locations_plant_id_idx`(`plant_id`),
    INDEX `production_order_locations_area_id_idx`(`area_id`),
    INDEX `production_order_locations_line_id_idx`(`line_id`),
    UNIQUE INDEX `production_order_locations_order_id_line_id_key`(`order_id`, `line_id`),
    PRIMARY KEY (`po_location_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `production_order_sources` (
    `po_source_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `source_type` VARCHAR(30) NOT NULL,
    `source_system` VARCHAR(60) NOT NULL,
    `document_no` VARCHAR(60) NOT NULL,
    `line_no` VARCHAR(20) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `production_order_sources_order_id_idx`(`order_id`),
    PRIMARY KEY (`po_source_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `production_order_dependencies` (
    `po_dependency_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `predecessor_id` INTEGER NOT NULL,
    `dependency_type` VARCHAR(20) NOT NULL,
    `lag_duration` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `lag_uom` VARCHAR(10) NOT NULL DEFAULT 'HOUR',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `production_order_dependencies_predecessor_id_idx`(`predecessor_id`),
    UNIQUE INDEX `production_order_dependencies_order_id_predecessor_id_key`(`order_id`, `predecessor_id`),
    PRIMARY KEY (`po_dependency_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `production_order_splits` (
    `po_split_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `split_seq` INTEGER NOT NULL,
    `work_order_no` VARCHAR(30) NOT NULL,
    `split_qty` DECIMAL(14, 4) NOT NULL,
    `reason` VARCHAR(60) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Generated',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `production_order_splits_work_order_no_key`(`work_order_no`),
    UNIQUE INDEX `production_order_splits_order_id_split_seq_key`(`order_id`, `split_seq`),
    PRIMARY KEY (`po_split_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `production_order_histories` (
    `po_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(30) NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `reason` TEXT NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `production_order_histories_order_id_idx`(`order_id`),
    PRIMARY KEY (`po_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `production_orders` ADD CONSTRAINT `production_orders_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_orders` ADD CONSTRAINT `production_orders_configuration_id_fkey` FOREIGN KEY (`configuration_id`) REFERENCES `product_configurations`(`product_configuration_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_orders` ADD CONSTRAINT `production_orders_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_locations` ADD CONSTRAINT `production_order_locations_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `production_orders`(`production_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_locations` ADD CONSTRAINT `production_order_locations_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_locations` ADD CONSTRAINT `production_order_locations_area_id_fkey` FOREIGN KEY (`area_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_locations` ADD CONSTRAINT `production_order_locations_line_id_fkey` FOREIGN KEY (`line_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_sources` ADD CONSTRAINT `production_order_sources_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `production_orders`(`production_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_dependencies` ADD CONSTRAINT `production_order_dependencies_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `production_orders`(`production_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_dependencies` ADD CONSTRAINT `production_order_dependencies_predecessor_id_fkey` FOREIGN KEY (`predecessor_id`) REFERENCES `production_orders`(`production_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_splits` ADD CONSTRAINT `production_order_splits_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `production_orders`(`production_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_order_histories` ADD CONSTRAINT `production_order_histories_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `production_orders`(`production_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

