-- CreateTable
CREATE TABLE `wip_units` (
    `wip_unit_id` INTEGER NOT NULL AUTO_INCREMENT,
    `wip_no` VARCHAR(20) NOT NULL,
    `session_id` INTEGER NULL,
    `parent_id` INTEGER NULL,
    `work_order_id` INTEGER NOT NULL,
    `operation_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `qty` DECIMAL(14, 4) NOT NULL,
    `uom_code` VARCHAR(20) NULL,
    `lot_no` VARCHAR(80) NOT NULL,
    `location` VARCHAR(100) NULL,
    `machine_code` VARCHAR(50) NULL,
    `work_center` VARCHAR(150) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'WAITING',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `wip_units_wip_no_key`(`wip_no`),
    INDEX `wip_units_session_id_idx`(`session_id`),
    INDEX `wip_units_parent_id_idx`(`parent_id`),
    INDEX `wip_units_work_order_id_idx`(`work_order_id`),
    INDEX `wip_units_operation_id_idx`(`operation_id`),
    INDEX `wip_units_product_id_idx`(`product_id`),
    PRIMARY KEY (`wip_unit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wip_transactions` (
    `wip_transaction_id` INTEGER NOT NULL AUTO_INCREMENT,
    `wip_id` INTEGER NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `from_operation` INTEGER NULL,
    `to_operation` INTEGER NULL,
    `qty` DECIMAL(14, 4) NOT NULL,
    `from_location` VARCHAR(100) NULL,
    `to_location` VARCHAR(100) NULL,
    `reason` VARCHAR(80) NULL,
    `remarks` TEXT NULL,
    `details` JSON NULL,
    `performed_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `wip_transactions_wip_id_idx`(`wip_id`),
    PRIMARY KEY (`wip_transaction_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wip_identifiers` (
    `wip_identifier_id` INTEGER NOT NULL AUTO_INCREMENT,
    `identifier` VARCHAR(80) NOT NULL,
    `id_type` VARCHAR(20) NOT NULL,
    `entity_type` VARCHAR(30) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `work_order_id` INTEGER NOT NULL,
    `wip_id` INTEGER NULL,
    `qty` DECIMAL(14, 4) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `generated_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `wip_identifiers_identifier_key`(`identifier`),
    INDEX `wip_identifiers_work_order_id_idx`(`work_order_id`),
    INDEX `wip_identifiers_wip_id_idx`(`wip_id`),
    PRIMARY KEY (`wip_identifier_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `output_confirmations` (
    `output_confirmation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NOT NULL,
    `qty` DECIMAL(14, 4) NOT NULL,
    `material_complete` BOOLEAN NOT NULL,
    `quality_complete` BOOLEAN NOT NULL,
    `label_complete` BOOLEAN NOT NULL,
    `result` VARCHAR(20) NOT NULL,
    `confirmed_by` VARCHAR(100) NULL,
    `confirmed_at` DATETIME(3) NOT NULL,
    `remarks` TEXT NULL,

    UNIQUE INDEX `output_confirmations_session_id_key`(`session_id`),
    PRIMARY KEY (`output_confirmation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `output_reversals` (
    `output_reversal_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NOT NULL,
    `qty` DECIMAL(14, 4) NOT NULL,
    `reason` VARCHAR(40) NOT NULL,
    `remarks` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `created_by` VARCHAR(100) NULL,
    `approved_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `output_reversals_session_id_idx`(`session_id`),
    PRIMARY KEY (`output_reversal_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wip_holds` (
    `wip_hold_id` INTEGER NOT NULL AUTO_INCREMENT,
    `wip_id` INTEGER NOT NULL,
    `qty` DECIMAL(14, 4) NOT NULL,
    `hold_type` VARCHAR(20) NOT NULL,
    `severity` VARCHAR(20) NOT NULL,
    `reason` VARCHAR(80) NOT NULL,
    `location` VARCHAR(100) NOT NULL,
    `description` TEXT NULL,
    `evidence` JSON NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'ON_HOLD',
    `created_by` VARCHAR(100) NULL,
    `released_by` VARCHAR(100) NULL,
    `released_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `wip_holds_wip_id_idx`(`wip_id`),
    PRIMARY KEY (`wip_hold_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wip_reworks` (
    `wip_rework_id` INTEGER NOT NULL AUTO_INCREMENT,
    `wip_id` INTEGER NOT NULL,
    `qty` DECIMAL(14, 4) NOT NULL,
    `rework_type` VARCHAR(20) NOT NULL,
    `reason` VARCHAR(40) NOT NULL,
    `instruction` TEXT NULL,
    `target_operation` VARCHAR(60) NOT NULL,
    `remarks` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `assigned_to` VARCHAR(100) NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `wip_reworks_wip_id_idx`(`wip_id`),
    PRIMARY KEY (`wip_rework_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `wip_units` ADD CONSTRAINT `wip_units_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `terminal_job_sessions`(`terminal_session_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_units` ADD CONSTRAINT `wip_units_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `wip_units`(`wip_unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_units` ADD CONSTRAINT `wip_units_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_units` ADD CONSTRAINT `wip_units_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_units` ADD CONSTRAINT `wip_units_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_transactions` ADD CONSTRAINT `wip_transactions_wip_id_fkey` FOREIGN KEY (`wip_id`) REFERENCES `wip_units`(`wip_unit_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_identifiers` ADD CONSTRAINT `wip_identifiers_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_identifiers` ADD CONSTRAINT `wip_identifiers_wip_id_fkey` FOREIGN KEY (`wip_id`) REFERENCES `wip_units`(`wip_unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `output_confirmations` ADD CONSTRAINT `output_confirmations_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `terminal_job_sessions`(`terminal_session_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `output_reversals` ADD CONSTRAINT `output_reversals_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `terminal_job_sessions`(`terminal_session_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_holds` ADD CONSTRAINT `wip_holds_wip_id_fkey` FOREIGN KEY (`wip_id`) REFERENCES `wip_units`(`wip_unit_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wip_reworks` ADD CONSTRAINT `wip_reworks_wip_id_fkey` FOREIGN KEY (`wip_id`) REFERENCES `wip_units`(`wip_unit_id`) ON DELETE CASCADE ON UPDATE CASCADE;

