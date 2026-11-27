-- AlterTable
ALTER TABLE `maintenance_requests` ADD COLUMN `work_order_id` INTEGER NULL;

-- CreateTable
CREATE TABLE `maintenance_work_orders` (
    `mwo_id` INTEGER NOT NULL AUTO_INCREMENT,
    `wo_no` VARCHAR(20) NOT NULL,
    `wo_type` VARCHAR(20) NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `source_type` VARCHAR(30) NOT NULL,
    `source_reference` VARCHAR(80) NULL,
    `request_id` INTEGER NULL,
    `pm_plan_id` INTEGER NULL,
    `pm_due_date` DATE NULL,
    `asset_id` INTEGER NOT NULL,
    `component` VARCHAR(100) NULL,
    `location` VARCHAR(100) NULL,
    `planned_start` DATETIME(3) NOT NULL,
    `planned_end` DATETIME(3) NULL,
    `test_required` BOOLEAN NOT NULL DEFAULT true,
    `handover_required` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(30) NOT NULL DEFAULT 'CREATED',
    `actual_start` DATETIME(3) NULL,
    `closed_at` DATETIME(3) NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `maintenance_work_orders_wo_no_key`(`wo_no`),
    INDEX `maintenance_work_orders_pm_plan_id_pm_due_date_idx`(`pm_plan_id`, `pm_due_date`),
    PRIMARY KEY (`mwo_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_tasks` (
    `mwo_task_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `seq` INTEGER NOT NULL,
    `task` VARCHAR(200) NOT NULL,
    `expected_result` VARCHAR(200) NOT NULL,
    `duration` DECIMAL(10, 2) NULL,
    `duration_uom` VARCHAR(10) NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(25) NOT NULL DEFAULT 'PENDING',

    INDEX `mwo_tasks_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_task_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_assignments` (
    `mwo_assignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `employee` VARCHAR(100) NULL,
    `team` VARCHAR(60) NULL,
    `supplier_id` INTEGER NULL,
    `role` VARCHAR(30) NOT NULL,
    `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `mwo_assignments_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_assignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_resources` (
    `mwo_resource_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `resource_type` VARCHAR(30) NOT NULL,
    `resource` VARCHAR(100) NOT NULL,
    `skill` VARCHAR(60) NULL,
    `supplier_id` INTEGER NULL,
    `qty` DECIMAL(10, 2) NOT NULL,
    `uom` VARCHAR(30) NULL,
    `required` BOOLEAN NOT NULL DEFAULT true,

    INDEX `mwo_resources_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_resource_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_spare_parts` (
    `mwo_spare_part_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `material_id` INTEGER NOT NULL,
    `component` VARCHAR(100) NULL,
    `planned_qty` DECIMAL(18, 4) NOT NULL,
    `uom_code` VARCHAR(30) NOT NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `substitute_allowed` BOOLEAN NOT NULL DEFAULT false,

    INDEX `mwo_spare_parts_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_spare_part_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_permits` (
    `mwo_permit_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `permit_type` VARCHAR(30) NOT NULL,
    `required` BOOLEAN NOT NULL DEFAULT true,
    `description` VARCHAR(200) NULL,
    `permit_no` VARCHAR(20) NULL,
    `valid_from` DATETIME(3) NULL,
    `valid_to` DATETIME(3) NULL,
    `issued_by` VARCHAR(100) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',

    UNIQUE INDEX `mwo_permits_permit_no_key`(`permit_no`),
    INDEX `mwo_permits_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_permit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_isolations` (
    `mwo_isolation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `isolation_type` VARCHAR(20) NOT NULL,
    `isolation_point` VARCHAR(100) NOT NULL,
    `required` BOOLEAN NOT NULL DEFAULT true,
    `description` VARCHAR(200) NULL,
    `isolated_by` VARCHAR(100) NULL,
    `isolated_at` DATETIME(3) NULL,
    `restored_by` VARCHAR(100) NULL,
    `restored_at` DATETIME(3) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',

    INDEX `mwo_isolations_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_isolation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_events` (
    `mwo_event_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `task_id` INTEGER NULL,
    `activity_type` VARCHAR(20) NOT NULL,
    `description` VARCHAR(200) NOT NULL,
    `start_time` DATETIME(3) NOT NULL,
    `end_time` DATETIME(3) NOT NULL,
    `performed_by` VARCHAR(100) NOT NULL,
    `labour_role` VARCHAR(30) NOT NULL,
    `remarks` VARCHAR(200) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `mwo_events_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_labour` (
    `mwo_labour_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `event_id` INTEGER NULL,
    `employee` VARCHAR(100) NOT NULL,
    `role` VARCHAR(30) NOT NULL,
    `start_time` DATETIME(3) NOT NULL,
    `end_time` DATETIME(3) NOT NULL,
    `hours` DECIMAL(8, 2) NOT NULL,

    INDEX `mwo_labour_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_labour_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_tool_usage` (
    `mwo_tool_usage_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `event_id` INTEGER NULL,
    `tool` VARCHAR(100) NOT NULL,
    `equipment_id` INTEGER NULL,
    `start_time` DATETIME(3) NOT NULL,
    `end_time` DATETIME(3) NOT NULL,
    `condition_before` VARCHAR(30) NOT NULL,
    `condition_after` VARCHAR(30) NOT NULL,

    INDEX `mwo_tool_usage_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_tool_usage_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_material_usage` (
    `mwo_material_usage_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `event_id` INTEGER NULL,
    `material_id` INTEGER NOT NULL,
    `category` VARCHAR(20) NOT NULL,
    `lot_ref` VARCHAR(60) NULL,
    `planned_qty` DECIMAL(18, 4) NOT NULL,
    `issued_qty` DECIMAL(18, 4) NOT NULL,
    `used_qty` DECIMAL(18, 4) NOT NULL,
    `returned_qty` DECIMAL(18, 4) NOT NULL,
    `scrap_qty` DECIMAL(18, 4) NOT NULL,
    `uom_code` VARCHAR(30) NOT NULL,
    `reason` VARCHAR(20) NOT NULL,
    `remarks` VARCHAR(200) NULL,

    INDEX `mwo_material_usage_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_material_usage_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_measurements` (
    `mwo_measurement_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `event_id` INTEGER NULL,
    `measurement` VARCHAR(60) NOT NULL,
    `before_value` DECIMAL(18, 4) NULL,
    `after_value` DECIMAL(18, 4) NOT NULL,
    `lower_limit` DECIMAL(18, 4) NOT NULL,
    `upper_limit` DECIMAL(18, 4) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `result` VARCHAR(10) NOT NULL,
    `remarks` VARCHAR(200) NULL,

    INDEX `mwo_measurements_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_measurement_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_task_completions` (
    `mwo_task_completion_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `task_id` INTEGER NOT NULL,
    `status` VARCHAR(25) NOT NULL,
    `notes` VARCHAR(200) NULL,
    `completed_by` VARCHAR(100) NOT NULL,
    `completed_at` DATETIME(3) NOT NULL,

    INDEX `mwo_task_completions_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_task_completion_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_diagnoses` (
    `mwo_diagnosis_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `task_id` INTEGER NULL,
    `failure_mode` VARCHAR(80) NOT NULL,
    `immediate_cause` VARCHAR(80) NOT NULL,
    `root_cause` VARCHAR(80) NOT NULL,
    `method` VARCHAR(60) NOT NULL,
    `evidence` JSON NULL,
    `notes` VARCHAR(255) NULL,
    `diagnosed_by` VARCHAR(100) NOT NULL,
    `diagnosed_at` DATETIME(3) NOT NULL,

    INDEX `mwo_diagnoses_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_diagnosis_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_repair_actions` (
    `mwo_repair_action_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `diagnosis_id` INTEGER NULL,
    `task_id` INTEGER NULL,
    `action_type` VARCHAR(20) NOT NULL,
    `component` VARCHAR(100) NOT NULL,
    `material_id` INTEGER NULL,
    `description` VARCHAR(255) NULL,
    `status` VARCHAR(20) NOT NULL,
    `completed_by` VARCHAR(100) NOT NULL,
    `completed_at` DATETIME(3) NULL,

    INDEX `mwo_repair_actions_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_repair_action_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_functional_tests` (
    `mwo_functional_test_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `task_id` INTEGER NULL,
    `test_type` VARCHAR(30) NOT NULL,
    `result` VARCHAR(30) NOT NULL,
    `notes` VARCHAR(255) NULL,
    `evidence` JSON NULL,
    `tested_by` VARCHAR(100) NOT NULL,
    `tested_at` DATETIME(3) NOT NULL,

    INDEX `mwo_functional_tests_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_functional_test_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_handovers` (
    `mwo_handover_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `asset_id` INTEGER NOT NULL,
    `handed_over_by` VARCHAR(100) NOT NULL,
    `accepted_by` VARCHAR(100) NOT NULL,
    `handover_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(30) NOT NULL,
    `restriction_notes` VARCHAR(255) NULL,
    `remarks` VARCHAR(255) NULL,

    INDEX `mwo_handovers_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_handover_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_exceptions` (
    `mwo_exception_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `task_id` INTEGER NULL,
    `exception_type` VARCHAR(30) NOT NULL,
    `severity` VARCHAR(10) NOT NULL,
    `description` VARCHAR(255) NULL,
    `reported_by` VARCHAR(100) NOT NULL,
    `reported_at` DATETIME(3) NOT NULL,
    `resolution` VARCHAR(255) NULL,
    `status` VARCHAR(20) NOT NULL,
    `resolved_by` VARCHAR(100) NULL,
    `resolved_at` DATETIME(3) NULL,

    INDEX `mwo_exceptions_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_exception_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_corrections` (
    `mwo_correction_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `entity_type` VARCHAR(30) NOT NULL,
    `record_id` INTEGER NOT NULL,
    `field` VARCHAR(40) NOT NULL,
    `old_value` VARCHAR(255) NULL,
    `new_value` VARCHAR(255) NOT NULL,
    `reason` VARCHAR(30) NOT NULL,
    `reason_description` VARCHAR(255) NULL,
    `requested_by` VARCHAR(100) NOT NULL,
    `requested_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `approved_by` VARCHAR(100) NULL,
    `approved_at` DATETIME(3) NULL,

    INDEX `mwo_corrections_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_correction_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_approvals` (
    `mwo_approval_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `approval_type` VARCHAR(20) NOT NULL,
    `approver` VARCHAR(100) NOT NULL,
    `decision` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `decided_by` VARCHAR(100) NULL,
    `decided_at` DATETIME(3) NULL,
    `correction_id` INTEGER NULL,
    `remarks` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `mwo_approvals_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_approval_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_closures` (
    `mwo_closure_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `summary` VARCHAR(255) NULL,
    `result` VARCHAR(30) NOT NULL,
    `outstanding_exceptions` INTEGER NOT NULL DEFAULT 0,
    `remarks` VARCHAR(255) NULL,
    `closed_by` VARCHAR(100) NOT NULL,
    `closed_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `mwo_closures_work_order_id_key`(`work_order_id`),
    PRIMARY KEY (`mwo_closure_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mwo_histories` (
    `mwo_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(30) NOT NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `reason` VARCHAR(150) NULL,
    `changed_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `mwo_histories_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `mwo_tasks` ADD CONSTRAINT `mwo_tasks_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_assignments` ADD CONSTRAINT `mwo_assignments_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_resources` ADD CONSTRAINT `mwo_resources_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_spare_parts` ADD CONSTRAINT `mwo_spare_parts_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_permits` ADD CONSTRAINT `mwo_permits_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_isolations` ADD CONSTRAINT `mwo_isolations_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_events` ADD CONSTRAINT `mwo_events_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_labour` ADD CONSTRAINT `mwo_labour_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_tool_usage` ADD CONSTRAINT `mwo_tool_usage_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_material_usage` ADD CONSTRAINT `mwo_material_usage_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_measurements` ADD CONSTRAINT `mwo_measurements_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_task_completions` ADD CONSTRAINT `mwo_task_completions_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_diagnoses` ADD CONSTRAINT `mwo_diagnoses_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_repair_actions` ADD CONSTRAINT `mwo_repair_actions_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_functional_tests` ADD CONSTRAINT `mwo_functional_tests_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_handovers` ADD CONSTRAINT `mwo_handovers_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_exceptions` ADD CONSTRAINT `mwo_exceptions_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_corrections` ADD CONSTRAINT `mwo_corrections_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_approvals` ADD CONSTRAINT `mwo_approvals_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_closures` ADD CONSTRAINT `mwo_closures_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mwo_histories` ADD CONSTRAINT `mwo_histories_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `maintenance_work_orders`(`mwo_id`) ON DELETE CASCADE ON UPDATE CASCADE;

