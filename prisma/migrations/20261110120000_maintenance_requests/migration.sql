-- CreateTable
CREATE TABLE `maintenance_requests` (
    `maintenance_request_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_no` VARCHAR(20) NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `request_type` VARCHAR(20) NOT NULL,
    `source_type` VARCHAR(30) NOT NULL,
    `source_reference` VARCHAR(60) NULL,
    `requested_by` VARCHAR(100) NULL,
    `requested_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `asset_id` INTEGER NULL,
    `component` VARCHAR(100) NULL,
    `org_unit_id` INTEGER NULL,
    `symptom_code` VARCHAR(40) NOT NULL,
    `failure_code` VARCHAR(40) NULL,
    `alarm_code` VARCHAR(20) NULL,
    `observed_condition` JSON NULL,
    `description` TEXT NULL,
    `downtime_event_id` INTEGER NULL,
    `execution_job_id` INTEGER NULL,
    `operation_id` INTEGER NULL,
    `breakdown_started_at` DATETIME(3) NULL,
    `maintenance_id` INTEGER NULL,
    `duplicate_of_id` INTEGER NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `maintenance_requests_request_no_key`(`request_no`),
    INDEX `maintenance_requests_asset_id_idx`(`asset_id`),
    PRIMARY KEY (`maintenance_request_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_assessments` (
    `maintenance_assessment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `asset_criticality` VARCHAR(20) NOT NULL,
    `production_status` VARCHAR(20) NOT NULL,
    `safety_impact` VARCHAR(10) NOT NULL,
    `quality_impact` VARCHAR(10) NOT NULL,
    `lost_capacity` DECIMAL(12, 2) NULL,
    `lost_capacity_uom` VARCHAR(20) NULL,
    `suspected_cause` VARCHAR(60) NOT NULL,
    `required_skills` JSON NOT NULL,
    `duration` DECIMAL(10, 2) NULL,
    `duration_uom` VARCHAR(10) NULL,
    `shutdown_required` VARCHAR(10) NOT NULL,
    `vendor_required` VARCHAR(10) NOT NULL,
    `notes` TEXT NULL,
    `assessed_by` VARCHAR(100) NULL,
    `assessed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_assessments_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_assessment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_triages` (
    `maintenance_triage_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `assessment_results` TEXT NULL,
    `decision` VARCHAR(30) NOT NULL,
    `notes` TEXT NULL,
    `decided_by` VARCHAR(100) NULL,
    `decided_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_triages_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_triage_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_duplicates` (
    `maintenance_duplicate_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `duplicate_of_id` INTEGER NOT NULL,
    `reason` VARCHAR(30) NOT NULL,
    `remarks` TEXT NULL,
    `checked_by` VARCHAR(100) NULL,
    `checked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_duplicates_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_duplicate_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_troubleshootings` (
    `maintenance_troubleshooting_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `check_performed` VARCHAR(200) NOT NULL,
    `result` VARCHAR(200) NOT NULL,
    `temporary_fix` VARCHAR(200) NULL,
    `resolved` VARCHAR(10) NOT NULL,
    `attachments` JSON NULL,
    `performed_by` VARCHAR(100) NULL,
    `performed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_troubleshootings_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_troubleshooting_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_containments` (
    `maintenance_containment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `action_type` VARCHAR(30) NOT NULL,
    `action_description` VARCHAR(200) NOT NULL,
    `person_in_charge` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `performed_by` VARCHAR(100) NULL,
    `performed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_containments_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_containment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_assignments` (
    `maintenance_assignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `team` VARCHAR(60) NOT NULL,
    `employee` VARCHAR(100) NOT NULL,
    `response_target` DATETIME(3) NOT NULL,
    `resolution_target` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ASSIGNED',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_assignments_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_assignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_escalations` (
    `maintenance_escalation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `level` VARCHAR(5) NOT NULL,
    `escalated_to` VARCHAR(60) NOT NULL,
    `reason` VARCHAR(200) NOT NULL,
    `escalated_by` VARCHAR(100) NULL,
    `escalated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_escalations_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_escalation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_request_histories` (
    `maintenance_request_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `request_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(30) NOT NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `reason` VARCHAR(150) NULL,
    `changed_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_request_histories_request_id_idx`(`request_id`),
    PRIMARY KEY (`maintenance_request_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `maintenance_assessments` ADD CONSTRAINT `maintenance_assessments_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_triages` ADD CONSTRAINT `maintenance_triages_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_duplicates` ADD CONSTRAINT `maintenance_duplicates_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_troubleshootings` ADD CONSTRAINT `maintenance_troubleshootings_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_containments` ADD CONSTRAINT `maintenance_containments_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_assignments` ADD CONSTRAINT `maintenance_assignments_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_escalations` ADD CONSTRAINT `maintenance_escalations_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_request_histories` ADD CONSTRAINT `maintenance_request_histories_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `maintenance_requests`(`maintenance_request_id`) ON DELETE CASCADE ON UPDATE CASCADE;

