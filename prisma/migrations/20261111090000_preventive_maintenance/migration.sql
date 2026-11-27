-- CreateTable
CREATE TABLE `pm_plans` (
    `pm_plan_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_code` VARCHAR(20) NOT NULL,
    `plan_name` VARCHAR(150) NOT NULL,
    `strategy` VARCHAR(30) NOT NULL,
    `maintenance_type` VARCHAR(30) NOT NULL,
    `owner` VARCHAR(100) NOT NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `generation_method` VARCHAR(30) NULL,
    `generate_before` DECIMAL(10, 2) NULL,
    `generate_before_uom` VARCHAR(10) NULL,
    `auto_generate` BOOLEAN NOT NULL DEFAULT true,
    `wo_type` VARCHAR(30) NULL,
    `approval_required` BOOLEAN NOT NULL DEFAULT false,
    `early_tolerance` INTEGER NULL,
    `late_tolerance` INTEGER NULL,
    `grace_period` INTEGER NULL,
    `warning_period` INTEGER NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pm_plans_plan_code_key`(`plan_code`),
    PRIMARY KEY (`pm_plan_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_plan_assets` (
    `pm_plan_asset_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `asset_id` INTEGER NOT NULL,
    `component` VARCHAR(100) NOT NULL,
    `assignment_type` VARCHAR(20) NOT NULL DEFAULT 'PRIMARY',
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',

    INDEX `pm_plan_assets_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_plan_asset_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_tasks` (
    `pm_task_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `plan_asset_id` INTEGER NULL,
    `seq` INTEGER NOT NULL,
    `instruction` VARCHAR(200) NOT NULL,
    `expected_result` VARCHAR(200) NOT NULL,
    `duration` DECIMAL(10, 2) NOT NULL,
    `duration_uom` VARCHAR(10) NOT NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `measurement_required` BOOLEAN NOT NULL DEFAULT false,

    INDEX `pm_tasks_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_task_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_checklist_items` (
    `pm_checklist_item_id` INTEGER NOT NULL AUTO_INCREMENT,
    `task_id` INTEGER NOT NULL,
    `seq` INTEGER NOT NULL,
    `item` VARCHAR(200) NOT NULL,
    `response_type` VARCHAR(20) NOT NULL,
    `unit` VARCHAR(30) NULL,
    `min_value` DECIMAL(18, 4) NULL,
    `max_value` DECIMAL(18, 4) NULL,
    `options` VARCHAR(255) NULL,
    `evidence_required` BOOLEAN NOT NULL DEFAULT false,

    INDEX `pm_checklist_items_task_id_idx`(`task_id`),
    PRIMARY KEY (`pm_checklist_item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_triggers` (
    `pm_trigger_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `trigger_type` VARCHAR(20) NOT NULL,
    `trigger_value` DECIMAL(18, 4) NULL,
    `uom` VARCHAR(20) NULL,
    `meter` VARCHAR(40) NULL,
    `condition_operator` VARCHAR(30) NULL,
    `condition_value` DECIMAL(18, 4) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',

    INDEX `pm_triggers_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_trigger_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_schedules` (
    `pm_schedule_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `calendar` VARCHAR(60) NULL,
    `shift` VARCHAR(20) NULL,
    `schedule_type` VARCHAR(20) NOT NULL,
    `recurrence` VARCHAR(10) NULL,
    `interval` INTEGER NULL,
    `day_rule` VARCHAR(20) NULL,
    `day_of_month` INTEGER NULL,
    `week_of_month` VARCHAR(5) NULL,
    `weekday` VARCHAR(10) NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NULL,
    `planned_start_time` VARCHAR(5) NOT NULL,
    `planned_duration` DECIMAL(10, 2) NOT NULL,
    `duration_uom` VARCHAR(10) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pm_schedules_plan_id_key`(`plan_id`),
    PRIMARY KEY (`pm_schedule_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_resources` (
    `pm_resource_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `resource_type` VARCHAR(30) NOT NULL,
    `skill` VARCHAR(60) NULL,
    `team` VARCHAR(60) NULL,
    `supplier_id` INTEGER NULL,
    `qty` INTEGER NOT NULL DEFAULT 1,
    `required` BOOLEAN NOT NULL DEFAULT true,

    INDEX `pm_resources_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_resource_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_spare_parts` (
    `pm_spare_part_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `plan_asset_id` INTEGER NULL,
    `material_id` INTEGER NOT NULL,
    `planned_qty` DECIMAL(18, 4) NOT NULL,
    `uom_code` VARCHAR(30) NOT NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `substitute_allowed` BOOLEAN NOT NULL DEFAULT false,

    INDEX `pm_spare_parts_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_spare_part_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_tools` (
    `pm_tool_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `tool_name` VARCHAR(100) NOT NULL,
    `equipment_id` INTEGER NULL,
    `tool_type` VARCHAR(30) NOT NULL,
    `qty` INTEGER NOT NULL DEFAULT 1,
    `calibration_required` BOOLEAN NOT NULL DEFAULT false,

    INDEX `pm_tools_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_tool_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_safety_requirements` (
    `pm_safety_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `requirement` VARCHAR(100) NOT NULL,
    `description` VARCHAR(200) NULL,
    `permit_required` BOOLEAN NOT NULL DEFAULT false,
    `isolation_required` BOOLEAN NOT NULL DEFAULT false,
    `ppe_required` BOOLEAN NOT NULL DEFAULT false,
    `ppe` VARCHAR(100) NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,

    INDEX `pm_safety_requirements_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_safety_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_overdue_actions` (
    `pm_overdue_action_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `action` VARCHAR(20) NOT NULL,
    `escalate_after` INTEGER NULL,
    `asset_block` BOOLEAN NOT NULL DEFAULT false,
    `notification` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',

    INDEX `pm_overdue_actions_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_overdue_action_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pm_plan_histories` (
    `pm_plan_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(20) NOT NULL,
    `new_status` VARCHAR(20) NOT NULL,
    `reason` VARCHAR(150) NULL,
    `changed_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pm_plan_histories_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`pm_plan_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `pm_plan_assets` ADD CONSTRAINT `pm_plan_assets_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_tasks` ADD CONSTRAINT `pm_tasks_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_tasks` ADD CONSTRAINT `pm_tasks_plan_asset_id_fkey` FOREIGN KEY (`plan_asset_id`) REFERENCES `pm_plan_assets`(`pm_plan_asset_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_checklist_items` ADD CONSTRAINT `pm_checklist_items_task_id_fkey` FOREIGN KEY (`task_id`) REFERENCES `pm_tasks`(`pm_task_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_triggers` ADD CONSTRAINT `pm_triggers_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_schedules` ADD CONSTRAINT `pm_schedules_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_resources` ADD CONSTRAINT `pm_resources_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_spare_parts` ADD CONSTRAINT `pm_spare_parts_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_spare_parts` ADD CONSTRAINT `pm_spare_parts_plan_asset_id_fkey` FOREIGN KEY (`plan_asset_id`) REFERENCES `pm_plan_assets`(`pm_plan_asset_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_tools` ADD CONSTRAINT `pm_tools_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_safety_requirements` ADD CONSTRAINT `pm_safety_requirements_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_overdue_actions` ADD CONSTRAINT `pm_overdue_actions_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pm_plan_histories` ADD CONSTRAINT `pm_plan_histories_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `pm_plans`(`pm_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

