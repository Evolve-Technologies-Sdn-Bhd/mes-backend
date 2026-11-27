-- DropForeignKey
ALTER TABLE `planned_work_order_materials` DROP FOREIGN KEY `planned_work_order_materials_material_id_fkey`;

-- DropForeignKey
ALTER TABLE `planned_work_order_materials` DROP FOREIGN KEY `planned_work_order_materials_work_order_id_fkey`;

-- DropTable
DROP TABLE `planned_work_order_materials`;

-- CreateTable
CREATE TABLE `material_requirements` (
    `material_requirement_id` INTEGER NOT NULL AUTO_INCREMENT,
    `requirement_no` VARCHAR(30) NOT NULL,
    `work_order_id` INTEGER NOT NULL,
    `operation_id` INTEGER NULL,
    `material_id` INTEGER NOT NULL,
    `original_material_id` INTEGER NULL,
    `bom_revision` VARCHAR(80) NULL,
    `bom_component_code` VARCHAR(80) NULL,
    `gross_qty` DECIMAL(14, 4) NOT NULL,
    `scrap_qty` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `net_qty` DECIMAL(14, 4) NOT NULL,
    `uom_code` VARCHAR(20) NULL,
    `requirement_date` DATETIME(3) NOT NULL,
    `readiness` VARCHAR(30) NOT NULL DEFAULT 'NOT_CHECKED',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_requirements_requirement_no_key`(`requirement_no`),
    INDEX `material_requirements_work_order_id_idx`(`work_order_id`),
    INDEX `material_requirements_operation_id_idx`(`operation_id`),
    INDEX `material_requirements_material_id_idx`(`material_id`),
    PRIMARY KEY (`material_requirement_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_receipts` (
    `material_receipt_id` INTEGER NOT NULL AUTO_INCREMENT,
    `receipt_no` VARCHAR(30) NOT NULL,
    `material_id` INTEGER NOT NULL,
    `quantity` DECIMAL(14, 4) NOT NULL,
    `uom_code` VARCHAR(20) NULL,
    `receipt_date` DATE NOT NULL,
    `source_type` VARCHAR(30) NOT NULL,
    `source_reference` VARCHAR(80) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Pending',
    `posted_at` DATETIME(3) NULL,
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_receipts_receipt_no_key`(`receipt_no`),
    INDEX `material_receipts_material_id_idx`(`material_id`),
    PRIMARY KEY (`material_receipt_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_reservations` (
    `material_reservation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `reservation_no` VARCHAR(30) NOT NULL,
    `purpose` VARCHAR(30) NOT NULL,
    `reference_type` VARCHAR(30) NOT NULL,
    `reference_no` VARCHAR(60) NOT NULL,
    `requirement_id` INTEGER NULL,
    `material_id` INTEGER NOT NULL,
    `available_qty` DECIMAL(14, 4) NOT NULL,
    `reserved_qty` DECIMAL(14, 4) NOT NULL,
    `reserved_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'RESERVED',
    `remarks` TEXT NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_reservations_reservation_no_key`(`reservation_no`),
    INDEX `material_reservations_material_id_idx`(`material_id`),
    INDEX `material_reservations_requirement_id_idx`(`requirement_id`),
    PRIMARY KEY (`material_reservation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_allocations` (
    `material_allocation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `allocation_no` VARCHAR(30) NOT NULL,
    `reservation_id` INTEGER NOT NULL,
    `allocated_qty` DECIMAL(14, 4) NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 1,
    `allocated_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ALLOCATED',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_allocations_allocation_no_key`(`allocation_no`),
    INDEX `material_allocations_reservation_id_idx`(`reservation_id`),
    PRIMARY KEY (`material_allocation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_shortages` (
    `material_shortage_id` INTEGER NOT NULL AUTO_INCREMENT,
    `shortage_no` VARCHAR(30) NOT NULL,
    `requirement_id` INTEGER NOT NULL,
    `required_qty` DECIMAL(14, 4) NOT NULL,
    `available_qty` DECIMAL(14, 4) NOT NULL,
    `shortage_qty` DECIMAL(14, 4) NOT NULL,
    `severity` VARCHAR(20) NOT NULL,
    `expected_available` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `resolved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_shortages_shortage_no_key`(`shortage_no`),
    INDEX `material_shortages_requirement_id_idx`(`requirement_id`),
    PRIMARY KEY (`material_shortage_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_substitute_recommendations` (
    `material_substitute_rec_id` INTEGER NOT NULL AUTO_INCREMENT,
    `requirement_id` INTEGER NOT NULL,
    `original_material_id` INTEGER NOT NULL,
    `substitute_material_id` INTEGER NOT NULL,
    `ratio` DECIMAL(10, 4) NOT NULL,
    `reason` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PROPOSED',
    `decided_by` VARCHAR(100) NULL,
    `decided_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `material_substitute_recommendations_requirement_id_idx`(`requirement_id`),
    INDEX `material_substitute_recommendations_substitute_material_id_idx`(`substitute_material_id`),
    PRIMARY KEY (`material_substitute_rec_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_readiness_histories` (
    `material_readiness_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `history_no` VARCHAR(20) NOT NULL,
    `requirement_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(30) NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `reason` TEXT NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_readiness_histories_history_no_key`(`history_no`),
    INDEX `material_readiness_histories_requirement_id_idx`(`requirement_id`),
    PRIMARY KEY (`material_readiness_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `material_requirements` ADD CONSTRAINT `material_requirements_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_requirements` ADD CONSTRAINT `material_requirements_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_requirements` ADD CONSTRAINT `material_requirements_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_receipts` ADD CONSTRAINT `material_receipts_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_reservations` ADD CONSTRAINT `material_reservations_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_reservations` ADD CONSTRAINT `material_reservations_requirement_id_fkey` FOREIGN KEY (`requirement_id`) REFERENCES `material_requirements`(`material_requirement_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_allocations` ADD CONSTRAINT `material_allocations_reservation_id_fkey` FOREIGN KEY (`reservation_id`) REFERENCES `material_reservations`(`material_reservation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_shortages` ADD CONSTRAINT `material_shortages_requirement_id_fkey` FOREIGN KEY (`requirement_id`) REFERENCES `material_requirements`(`material_requirement_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_substitute_recommendations` ADD CONSTRAINT `material_substitute_recommendations_requirement_id_fkey` FOREIGN KEY (`requirement_id`) REFERENCES `material_requirements`(`material_requirement_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_substitute_recommendations` ADD CONSTRAINT `material_substitute_recommendations_substitute_material_id_fkey` FOREIGN KEY (`substitute_material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_readiness_histories` ADD CONSTRAINT `material_readiness_histories_requirement_id_fkey` FOREIGN KEY (`requirement_id`) REFERENCES `material_requirements`(`material_requirement_id`) ON DELETE CASCADE ON UPDATE CASCADE;

