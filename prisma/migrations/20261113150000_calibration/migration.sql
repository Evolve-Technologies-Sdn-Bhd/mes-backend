-- CreateTable
CREATE TABLE `cal_plans` (
    `cal_plan_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_code` VARCHAR(20) NOT NULL,
    `plan_name` VARCHAR(150) NOT NULL,
    `asset_id` INTEGER NOT NULL,
    `calibration_type` VARCHAR(20) NOT NULL,
    `frequency_value` INTEGER NOT NULL,
    `frequency_unit` VARCHAR(10) NOT NULL,
    `revision_no` INTEGER NOT NULL DEFAULT 1,
    `effective_date` DATE NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `description` VARCHAR(255) NULL,
    `procedure_name` VARCHAR(150) NULL,
    `procedure_revision` VARCHAR(30) NULL,
    `document_reference` VARCHAR(80) NULL,
    `temperature_min` DECIMAL(8, 2) NULL,
    `temperature_max` DECIMAL(8, 2) NULL,
    `temperature_unit` VARCHAR(5) NULL,
    `humidity_min` DECIMAL(8, 2) NULL,
    `humidity_max` DECIMAL(8, 2) NULL,
    `stabilization_minutes` INTEGER NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `cal_plans_plan_code_key`(`plan_code`),
    PRIMARY KEY (`cal_plan_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_points` (
    `cal_point_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `seq` INTEGER NOT NULL,
    `point_name` VARCHAR(80) NOT NULL,
    `nominal` DECIMAL(18, 6) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `tolerance_min` DECIMAL(18, 6) NOT NULL,
    `tolerance_max` DECIMAL(18, 6) NOT NULL,
    `standard_requirement` VARCHAR(20) NOT NULL,
    `standard_asset_id` INTEGER NULL,
    `remarks` VARCHAR(200) NULL,

    INDEX `cal_points_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`cal_point_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_schedules` (
    `cal_schedule_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `asset_id` INTEGER NOT NULL,
    `scheduled_date` DATETIME(3) NOT NULL,
    `due_date` DATETIME(3) NOT NULL,
    `record_id` INTEGER NULL,
    `completion_date` DATETIME(3) NULL,
    `remarks` VARCHAR(200) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cal_schedules_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`cal_schedule_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_records` (
    `cal_record_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_no` VARCHAR(20) NOT NULL,
    `plan_id` INTEGER NOT NULL,
    `asset_id` INTEGER NOT NULL,
    `calibration_date` DATE NOT NULL,
    `service_type` VARCHAR(10) NOT NULL,
    `provider_id` INTEGER NULL,
    `technical_result` VARCHAR(20) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `remarks` VARCHAR(255) NULL,
    `performed_by` VARCHAR(100) NOT NULL,
    `start_time` DATETIME(3) NOT NULL,
    `end_time` DATETIME(3) NOT NULL,
    `actual_temperature` DECIMAL(8, 2) NOT NULL,
    `temperature_unit` VARCHAR(5) NOT NULL,
    `actual_humidity` DECIMAL(8, 2) NOT NULL,
    `execution_notes` VARCHAR(255) NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `cal_records_record_no_key`(`record_no`),
    INDEX `cal_records_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`cal_record_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_standards` (
    `cal_standard_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_id` INTEGER NOT NULL,
    `standard_asset_id` INTEGER NOT NULL,
    `certificate_no` VARCHAR(60) NOT NULL,
    `expiry_date` DATE NOT NULL,
    `verification_status` VARCHAR(20) NOT NULL,
    `remarks` VARCHAR(200) NULL,

    INDEX `cal_standards_record_id_idx`(`record_id`),
    PRIMARY KEY (`cal_standard_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_results` (
    `cal_result_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_id` INTEGER NOT NULL,
    `point_id` INTEGER NOT NULL,
    `point_name` VARCHAR(80) NOT NULL,
    `nominal` DECIMAL(18, 6) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `tolerance_min` DECIMAL(18, 6) NOT NULL,
    `tolerance_max` DECIMAL(18, 6) NOT NULL,
    `as_found` DECIMAL(18, 6) NOT NULL,
    `as_found_error` DECIMAL(18, 6) NOT NULL,
    `as_found_result` VARCHAR(10) NOT NULL,
    `uncertainty` DECIMAL(18, 6) NOT NULL,
    `adjustment_required` BOOLEAN NOT NULL DEFAULT false,
    `adjustment_type` VARCHAR(20) NULL,
    `adjustment_description` VARCHAR(200) NULL,
    `adjusted_by` VARCHAR(100) NULL,
    `as_left` DECIMAL(18, 6) NULL,
    `as_left_error` DECIMAL(18, 6) NULL,
    `as_left_result` VARCHAR(10) NULL,
    `as_left_uncertainty` DECIMAL(18, 6) NULL,
    `final_result` VARCHAR(10) NOT NULL,

    INDEX `cal_results_record_id_idx`(`record_id`),
    PRIMARY KEY (`cal_result_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_certificates` (
    `cal_certificate_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_id` INTEGER NOT NULL,
    `certificate_no` VARCHAR(30) NOT NULL,
    `certificate_type` VARCHAR(20) NOT NULL,
    `issued_date` DATETIME(3) NOT NULL,
    `verification_status` VARCHAR(20) NOT NULL,
    `verified_by` VARCHAR(100) NOT NULL,
    `files` JSON NULL,

    UNIQUE INDEX `cal_certificates_certificate_no_key`(`certificate_no`),
    INDEX `cal_certificates_record_id_idx`(`record_id`),
    PRIMARY KEY (`cal_certificate_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_approvals` (
    `cal_approval_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_id` INTEGER NOT NULL,
    `level` VARCHAR(30) NOT NULL,
    `approver` VARCHAR(100) NOT NULL,
    `decision` VARCHAR(20) NOT NULL,
    `comments` VARCHAR(255) NULL,
    `decided_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cal_approvals_record_id_idx`(`record_id`),
    PRIMARY KEY (`cal_approval_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_labels` (
    `cal_label_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_id` INTEGER NOT NULL,
    `asset_id` INTEGER NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `issued_date` DATETIME(3) NOT NULL,
    `valid_until` DATETIME(3) NULL,
    `issued_by` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `cal_labels_record_id_key`(`record_id`),
    PRIMARY KEY (`cal_label_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_failures` (
    `cal_failure_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_id` INTEGER NOT NULL,
    `failure_type` VARCHAR(30) NOT NULL,
    `severity` VARCHAR(10) NOT NULL,
    `description` VARCHAR(255) NULL,
    `impact_scope` VARCHAR(30) NOT NULL,
    `affected_from` DATETIME(3) NOT NULL,
    `affected_to` DATETIME(3) NULL,
    `risk_level` VARCHAR(10) NOT NULL,
    `impact_assessment` VARCHAR(255) NULL,
    `assessed_by` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cal_failures_record_id_idx`(`record_id`),
    PRIMARY KEY (`cal_failure_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_corrective_actions` (
    `cal_corrective_action_id` INTEGER NOT NULL AUTO_INCREMENT,
    `failure_id` INTEGER NOT NULL,
    `action_type` VARCHAR(30) NOT NULL,
    `description` VARCHAR(255) NULL,
    `assigned_to` VARCHAR(100) NOT NULL,
    `target_date` DATETIME(3) NOT NULL,
    `completed_date` DATETIME(3) NULL,
    `evidence` JSON NULL,
    `status` VARCHAR(20) NOT NULL,

    INDEX `cal_corrective_actions_failure_id_idx`(`failure_id`),
    PRIMARY KEY (`cal_corrective_action_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cal_audits` (
    `cal_audit_id` INTEGER NOT NULL AUTO_INCREMENT,
    `record_id` INTEGER NULL,
    `entity_type` VARCHAR(30) NOT NULL,
    `entity_code` VARCHAR(30) NOT NULL,
    `event_type` VARCHAR(30) NOT NULL,
    `previous_value` VARCHAR(80) NULL,
    `new_value` VARCHAR(80) NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `remarks` VARCHAR(255) NULL,

    INDEX `cal_audits_record_id_idx`(`record_id`),
    PRIMARY KEY (`cal_audit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `cal_points` ADD CONSTRAINT `cal_points_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `cal_plans`(`cal_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_schedules` ADD CONSTRAINT `cal_schedules_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `cal_plans`(`cal_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_records` ADD CONSTRAINT `cal_records_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `cal_plans`(`cal_plan_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_standards` ADD CONSTRAINT `cal_standards_record_id_fkey` FOREIGN KEY (`record_id`) REFERENCES `cal_records`(`cal_record_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_results` ADD CONSTRAINT `cal_results_record_id_fkey` FOREIGN KEY (`record_id`) REFERENCES `cal_records`(`cal_record_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_certificates` ADD CONSTRAINT `cal_certificates_record_id_fkey` FOREIGN KEY (`record_id`) REFERENCES `cal_records`(`cal_record_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_approvals` ADD CONSTRAINT `cal_approvals_record_id_fkey` FOREIGN KEY (`record_id`) REFERENCES `cal_records`(`cal_record_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_labels` ADD CONSTRAINT `cal_labels_record_id_fkey` FOREIGN KEY (`record_id`) REFERENCES `cal_records`(`cal_record_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_failures` ADD CONSTRAINT `cal_failures_record_id_fkey` FOREIGN KEY (`record_id`) REFERENCES `cal_records`(`cal_record_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cal_corrective_actions` ADD CONSTRAINT `cal_corrective_actions_failure_id_fkey` FOREIGN KEY (`failure_id`) REFERENCES `cal_failures`(`cal_failure_id`) ON DELETE CASCADE ON UPDATE CASCADE;

