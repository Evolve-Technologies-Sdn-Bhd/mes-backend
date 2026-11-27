-- DropForeignKey
ALTER TABLE `production_order_splits` DROP FOREIGN KEY `production_order_splits_order_id_fkey`;

-- DropTable
DROP TABLE `production_order_splits`;

-- CreateTable
CREATE TABLE `planned_work_orders` (
    `planned_work_order_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_no` VARCHAR(30) NOT NULL,
    `production_order_id` INTEGER NOT NULL,
    `split_seq` INTEGER NOT NULL,
    `split_reason` VARCHAR(60) NOT NULL DEFAULT 'Full Order',
    `work_order_type` VARCHAR(20) NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `product_id` INTEGER NOT NULL,
    `plant_id` INTEGER NOT NULL,
    `line_id` INTEGER NOT NULL,
    `configuration_id` INTEGER NULL,
    `configuration_code` VARCHAR(40) NULL,
    `engineering_revision` VARCHAR(80) NULL,
    `bom_revision` VARCHAR(80) NULL,
    `routing_revision` VARCHAR(80) NULL,
    `recipe_revision` VARCHAR(80) NULL,
    `planned_qty` DECIMAL(14, 4) NOT NULL,
    `uom_id` INTEGER NOT NULL,
    `planned_start` DATETIME(3) NOT NULL,
    `planned_end` DATETIME(3) NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `planned_work_orders_work_order_no_key`(`work_order_no`),
    INDEX `planned_work_orders_product_id_idx`(`product_id`),
    INDEX `planned_work_orders_plant_id_idx`(`plant_id`),
    INDEX `planned_work_orders_line_id_idx`(`line_id`),
    INDEX `planned_work_orders_configuration_id_idx`(`configuration_id`),
    UNIQUE INDEX `planned_work_orders_production_order_id_split_seq_key`(`production_order_id`, `split_seq`),
    PRIMARY KEY (`planned_work_order_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `planned_work_order_operations` (
    `pwo_operation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `routing_operation_id` INTEGER NULL,
    `sequence` INTEGER NOT NULL,
    `operation_code` VARCHAR(40) NOT NULL,
    `operation_name` VARCHAR(160) NOT NULL,
    `planned_qty` DECIMAL(14, 4) NOT NULL,
    `planned_start` DATETIME(3) NOT NULL,
    `planned_end` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Planned',
    `is_custom` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `planned_work_order_operations_work_order_id_sequence_key`(`work_order_id`, `sequence`),
    PRIMARY KEY (`pwo_operation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `planned_work_order_resources` (
    `pwo_resource_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `operation_id` INTEGER NOT NULL,
    `resource_type` VARCHAR(30) NOT NULL,
    `required_resource` VARCHAR(160) NOT NULL,
    `quantity` DECIMAL(10, 2) NOT NULL DEFAULT 1,
    `duration` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    `duration_uom` VARCHAR(10) NOT NULL DEFAULT 'HOUR',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `planned_work_order_resources_work_order_id_idx`(`work_order_id`),
    INDEX `planned_work_order_resources_operation_id_idx`(`operation_id`),
    PRIMARY KEY (`pwo_resource_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `planned_work_order_assignments` (
    `pwo_assignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `operation_id` INTEGER NOT NULL,
    `org_unit_id` INTEGER NULL,
    `equipment_id` INTEGER NULL,
    `employee_id` INTEGER NULL,
    `assigned_from` DATETIME(3) NOT NULL,
    `assigned_to` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Planned',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `planned_work_order_assignments_work_order_id_idx`(`work_order_id`),
    INDEX `planned_work_order_assignments_operation_id_idx`(`operation_id`),
    INDEX `planned_work_order_assignments_org_unit_id_idx`(`org_unit_id`),
    INDEX `planned_work_order_assignments_equipment_id_idx`(`equipment_id`),
    INDEX `planned_work_order_assignments_employee_id_idx`(`employee_id`),
    PRIMARY KEY (`pwo_assignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `planned_work_order_materials` (
    `pwo_material_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `material_id` INTEGER NULL,
    `material_code` VARCHAR(60) NOT NULL,
    `material_name` VARCHAR(200) NOT NULL,
    `required_qty` DECIMAL(14, 4) NOT NULL,
    `reserved_qty` DECIMAL(14, 4) NULL,
    `uom_code` VARCHAR(20) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `planned_work_order_materials_work_order_id_idx`(`work_order_id`),
    INDEX `planned_work_order_materials_material_id_idx`(`material_id`),
    PRIMARY KEY (`pwo_material_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `planned_work_order_histories` (
    `pwo_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(30) NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `reason` TEXT NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `planned_work_order_histories_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`pwo_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `planned_work_orders` ADD CONSTRAINT `planned_work_orders_production_order_id_fkey` FOREIGN KEY (`production_order_id`) REFERENCES `production_orders`(`production_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_orders` ADD CONSTRAINT `planned_work_orders_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_orders` ADD CONSTRAINT `planned_work_orders_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_orders` ADD CONSTRAINT `planned_work_orders_line_id_fkey` FOREIGN KEY (`line_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_orders` ADD CONSTRAINT `planned_work_orders_configuration_id_fkey` FOREIGN KEY (`configuration_id`) REFERENCES `product_configurations`(`product_configuration_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_orders` ADD CONSTRAINT `planned_work_orders_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_operations` ADD CONSTRAINT `planned_work_order_operations_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_resources` ADD CONSTRAINT `planned_work_order_resources_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_resources` ADD CONSTRAINT `planned_work_order_resources_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_assignments` ADD CONSTRAINT `planned_work_order_assignments_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_assignments` ADD CONSTRAINT `planned_work_order_assignments_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_assignments` ADD CONSTRAINT `planned_work_order_assignments_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_assignments` ADD CONSTRAINT `planned_work_order_assignments_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_assignments` ADD CONSTRAINT `planned_work_order_assignments_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_materials` ADD CONSTRAINT `planned_work_order_materials_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_materials` ADD CONSTRAINT `planned_work_order_materials_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `planned_work_order_histories` ADD CONSTRAINT `planned_work_order_histories_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

