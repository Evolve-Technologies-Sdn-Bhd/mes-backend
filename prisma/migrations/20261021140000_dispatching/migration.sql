-- CreateTable
CREATE TABLE `dispatch_lists` (
    `dispatch_list_id` INTEGER NOT NULL AUTO_INCREMENT,
    `list_no` VARCHAR(30) NOT NULL,
    `plant_id` INTEGER NOT NULL,
    `work_center_id` INTEGER NOT NULL,
    `dispatch_at` DATETIME(3) NOT NULL,
    `source` VARCHAR(30) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `dispatch_lists_list_no_key`(`list_no`),
    INDEX `dispatch_lists_plant_id_idx`(`plant_id`),
    INDEX `dispatch_lists_work_center_id_idx`(`work_center_id`),
    PRIMARY KEY (`dispatch_list_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dispatch_items` (
    `dispatch_item_id` INTEGER NOT NULL AUTO_INCREMENT,
    `item_no` VARCHAR(20) NOT NULL,
    `list_id` INTEGER NOT NULL,
    `operation_id` INTEGER NOT NULL,
    `schedule_item_id` INTEGER NULL,
    `resource_id` INTEGER NULL,
    `sequence` INTEGER NOT NULL,
    `planned_start` DATETIME(3) NOT NULL,
    `planned_end` DATETIME(3) NOT NULL,
    `required_hours` DECIMAL(8, 2) NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `priority_overridden` BOOLEAN NOT NULL DEFAULT false,
    `readiness` VARCHAR(20) NOT NULL DEFAULT 'NOT_CHECKED',
    `status` VARCHAR(20) NOT NULL DEFAULT 'WAITING',
    `released_at` DATETIME(3) NULL,
    `released_by` VARCHAR(100) NULL,
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `dispatch_items_item_no_key`(`item_no`),
    INDEX `dispatch_items_list_id_idx`(`list_id`),
    INDEX `dispatch_items_operation_id_idx`(`operation_id`),
    INDEX `dispatch_items_schedule_item_id_idx`(`schedule_item_id`),
    INDEX `dispatch_items_resource_id_idx`(`resource_id`),
    PRIMARY KEY (`dispatch_item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dispatch_checks` (
    `dispatch_check_id` INTEGER NOT NULL AUTO_INCREMENT,
    `item_id` INTEGER NOT NULL,
    `check_type` VARCHAR(40) NOT NULL,
    `result` VARCHAR(20) NOT NULL,
    `message` VARCHAR(300) NULL,
    `checked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dispatch_checks_item_id_idx`(`item_id`),
    PRIMARY KEY (`dispatch_check_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dispatch_holds` (
    `dispatch_hold_id` INTEGER NOT NULL AUTO_INCREMENT,
    `hold_no` VARCHAR(20) NOT NULL,
    `work_order_id` INTEGER NOT NULL,
    `operation_id` INTEGER NULL,
    `hold_type` VARCHAR(30) NOT NULL,
    `reference` VARCHAR(60) NULL,
    `reason` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `created_by` VARCHAR(100) NULL,
    `cleared_by` VARCHAR(100) NULL,
    `cleared_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `dispatch_holds_hold_no_key`(`hold_no`),
    INDEX `dispatch_holds_work_order_id_idx`(`work_order_id`),
    INDEX `dispatch_holds_operation_id_idx`(`operation_id`),
    PRIMARY KEY (`dispatch_hold_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dispatch_reassignments` (
    `dispatch_reassignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `item_id` INTEGER NOT NULL,
    `previous_work_center` VARCHAR(150) NULL,
    `new_work_center` VARCHAR(150) NULL,
    `previous_asset` VARCHAR(60) NULL,
    `new_asset` VARCHAR(60) NULL,
    `reason` VARCHAR(30) NOT NULL,
    `remarks` TEXT NULL,
    `reassigned_by` VARCHAR(100) NULL,
    `reassigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dispatch_reassignments_item_id_idx`(`item_id`),
    PRIMARY KEY (`dispatch_reassignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dispatch_exceptions` (
    `dispatch_exception_id` INTEGER NOT NULL AUTO_INCREMENT,
    `exception_no` VARCHAR(20) NOT NULL,
    `item_id` INTEGER NOT NULL,
    `exception_type` VARCHAR(40) NOT NULL,
    `severity` VARCHAR(20) NOT NULL,
    `reason` VARCHAR(40) NOT NULL,
    `message` VARCHAR(300) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `resolution_action` VARCHAR(40) NULL,
    `comments` TEXT NULL,
    `resolved_by` VARCHAR(100) NULL,
    `resolved_at` DATETIME(3) NULL,
    `detected_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `dispatch_exceptions_exception_no_key`(`exception_no`),
    INDEX `dispatch_exceptions_item_id_idx`(`item_id`),
    PRIMARY KEY (`dispatch_exception_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dispatch_status_histories` (
    `dispatch_status_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `item_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(20) NULL,
    `new_status` VARCHAR(20) NOT NULL,
    `reason` TEXT NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dispatch_status_histories_item_id_idx`(`item_id`),
    PRIMARY KEY (`dispatch_status_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `dispatch_lists` ADD CONSTRAINT `dispatch_lists_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_lists` ADD CONSTRAINT `dispatch_lists_work_center_id_fkey` FOREIGN KEY (`work_center_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_items` ADD CONSTRAINT `dispatch_items_list_id_fkey` FOREIGN KEY (`list_id`) REFERENCES `dispatch_lists`(`dispatch_list_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_items` ADD CONSTRAINT `dispatch_items_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_items` ADD CONSTRAINT `dispatch_items_schedule_item_id_fkey` FOREIGN KEY (`schedule_item_id`) REFERENCES `production_schedule_items`(`schedule_item_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_items` ADD CONSTRAINT `dispatch_items_resource_id_fkey` FOREIGN KEY (`resource_id`) REFERENCES `capacity_resources`(`capacity_resource_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_checks` ADD CONSTRAINT `dispatch_checks_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `dispatch_items`(`dispatch_item_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_holds` ADD CONSTRAINT `dispatch_holds_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_holds` ADD CONSTRAINT `dispatch_holds_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_reassignments` ADD CONSTRAINT `dispatch_reassignments_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `dispatch_items`(`dispatch_item_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_exceptions` ADD CONSTRAINT `dispatch_exceptions_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `dispatch_items`(`dispatch_item_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatch_status_histories` ADD CONSTRAINT `dispatch_status_histories_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `dispatch_items`(`dispatch_item_id`) ON DELETE CASCADE ON UPDATE CASCADE;

