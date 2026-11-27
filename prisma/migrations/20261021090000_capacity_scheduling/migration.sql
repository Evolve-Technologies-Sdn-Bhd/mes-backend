-- CreateTable
CREATE TABLE `capacity_resources` (
    `capacity_resource_id` INTEGER NOT NULL AUTO_INCREMENT,
    `resource_code` VARCHAR(40) NOT NULL,
    `resource_type` VARCHAR(20) NOT NULL,
    `org_unit_id` INTEGER NOT NULL,
    `equipment_id` INTEGER NULL,
    `standard_capacity` DECIMAL(8, 2) NOT NULL,
    `capacity_uom` VARCHAR(20) NOT NULL DEFAULT 'HOUR/DAY',
    `display_sequence` INTEGER NOT NULL DEFAULT 1,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `capacity_resources_resource_code_key`(`resource_code`),
    INDEX `capacity_resources_org_unit_id_idx`(`org_unit_id`),
    INDEX `capacity_resources_equipment_id_idx`(`equipment_id`),
    PRIMARY KEY (`capacity_resource_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `capacity_calendars` (
    `capacity_calendar_id` INTEGER NOT NULL AUTO_INCREMENT,
    `resource_id` INTEGER NOT NULL,
    `calendar_name` VARCHAR(120) NOT NULL,
    `available_from` DATE NOT NULL,
    `available_to` DATE NOT NULL,
    `shift_start` VARCHAR(5) NOT NULL,
    `shift_end` VARCHAR(5) NOT NULL,
    `break_start` VARCHAR(5) NULL,
    `break_end` VARCHAR(5) NULL,
    `maintenance_hours` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `shutdown_hours` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `working_days` VARCHAR(40) NOT NULL DEFAULT 'MON,TUE,WED,THU,FRI,SAT',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `capacity_calendars_resource_id_idx`(`resource_id`),
    PRIMARY KEY (`capacity_calendar_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scheduling_rules` (
    `scheduling_rule_id` INTEGER NOT NULL AUTO_INCREMENT,
    `priority` INTEGER NOT NULL,
    `rule_type` VARCHAR(40) NOT NULL,
    `setting` VARCHAR(40) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`scheduling_rule_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `production_schedules` (
    `production_schedule_id` INTEGER NOT NULL AUTO_INCREMENT,
    `schedule_no` VARCHAR(20) NOT NULL,
    `plant_id` INTEGER NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `method` VARCHAR(20) NOT NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NOT NULL,
    `rules` JSON NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `production_schedules_schedule_no_key`(`schedule_no`),
    INDEX `production_schedules_plant_id_idx`(`plant_id`),
    PRIMARY KEY (`production_schedule_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `production_schedule_items` (
    `schedule_item_id` INTEGER NOT NULL AUTO_INCREMENT,
    `item_no` VARCHAR(20) NOT NULL,
    `schedule_id` INTEGER NOT NULL,
    `operation_id` INTEGER NOT NULL,
    `resource_id` INTEGER NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `required_hours` DECIMAL(8, 2) NOT NULL,
    `quantity` DECIMAL(14, 4) NOT NULL,
    `segment` INTEGER NOT NULL DEFAULT 1,
    `sequence` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `production_schedule_items_item_no_key`(`item_no`),
    INDEX `production_schedule_items_schedule_id_idx`(`schedule_id`),
    INDEX `production_schedule_items_operation_id_idx`(`operation_id`),
    INDEX `production_schedule_items_resource_id_idx`(`resource_id`),
    PRIMARY KEY (`schedule_item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `schedule_conflicts` (
    `schedule_conflict_id` INTEGER NOT NULL AUTO_INCREMENT,
    `conflict_no` VARCHAR(20) NOT NULL,
    `schedule_item_id` INTEGER NOT NULL,
    `conflict_type` VARCHAR(30) NOT NULL,
    `severity` VARCHAR(20) NOT NULL,
    `message` VARCHAR(300) NOT NULL,
    `required_hours` DECIMAL(8, 2) NULL,
    `available_hours` DECIMAL(8, 2) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `resolution` VARCHAR(20) NULL,
    `reason` VARCHAR(40) NULL,
    `remarks` TEXT NULL,
    `resolved_by` VARCHAR(100) NULL,
    `resolved_at` DATETIME(3) NULL,
    `detected_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `schedule_conflicts_conflict_no_key`(`conflict_no`),
    INDEX `schedule_conflicts_schedule_item_id_idx`(`schedule_item_id`),
    PRIMARY KEY (`schedule_conflict_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `schedule_reschedule_histories` (
    `reschedule_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `schedule_item_id` INTEGER NULL,
    `item_label` VARCHAR(80) NOT NULL,
    `old_start` DATETIME(3) NOT NULL,
    `old_end` DATETIME(3) NOT NULL,
    `new_start` DATETIME(3) NOT NULL,
    `new_end` DATETIME(3) NOT NULL,
    `old_resource` VARCHAR(40) NULL,
    `new_resource` VARCHAR(40) NULL,
    `reason` VARCHAR(40) NOT NULL,
    `remarks` TEXT NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `schedule_reschedule_histories_schedule_item_id_idx`(`schedule_item_id`),
    PRIMARY KEY (`reschedule_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `capacity_resources` ADD CONSTRAINT `capacity_resources_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `capacity_resources` ADD CONSTRAINT `capacity_resources_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `capacity_calendars` ADD CONSTRAINT `capacity_calendars_resource_id_fkey` FOREIGN KEY (`resource_id`) REFERENCES `capacity_resources`(`capacity_resource_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_schedules` ADD CONSTRAINT `production_schedules_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_schedule_items` ADD CONSTRAINT `production_schedule_items_schedule_id_fkey` FOREIGN KEY (`schedule_id`) REFERENCES `production_schedules`(`production_schedule_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_schedule_items` ADD CONSTRAINT `production_schedule_items_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `production_schedule_items` ADD CONSTRAINT `production_schedule_items_resource_id_fkey` FOREIGN KEY (`resource_id`) REFERENCES `capacity_resources`(`capacity_resource_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `schedule_conflicts` ADD CONSTRAINT `schedule_conflicts_schedule_item_id_fkey` FOREIGN KEY (`schedule_item_id`) REFERENCES `production_schedule_items`(`schedule_item_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `schedule_reschedule_histories` ADD CONSTRAINT `schedule_reschedule_histories_schedule_item_id_fkey` FOREIGN KEY (`schedule_item_id`) REFERENCES `production_schedule_items`(`schedule_item_id`) ON DELETE SET NULL ON UPDATE CASCADE;

