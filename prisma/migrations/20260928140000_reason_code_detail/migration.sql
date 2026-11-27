-- Reason Code: the full form — description, effective dates, the nine
-- validation switches, approval/action configuration with its NCR, CAPA,
-- maintenance and notification blocks, and the module assignment table.
--
-- Additive: new nullable columns (booleans default false) and one new table.
-- The four reason tables are empty, so there is no data to preserve.

-- AlterTable
ALTER TABLE `reason_codes` ADD COLUMN `affect_oee` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `approval_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `approval_workflow` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `attachment_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `auto_assign_team` VARCHAR(60) NULL,
    ADD COLUMN `auto_create_capa` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `auto_create_ncr` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `capa_priority` VARCHAR(30) NULL,
    ADD COLUMN `capa_type` VARCHAR(60) NULL,
    ADD COLUMN `comment_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `corrective_action_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `create_capa` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `create_maintenance_request` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `create_ncr` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `description` TEXT NULL,
    ADD COLUMN `effective_from` DATE NULL,
    ADD COLUMN `effective_to` DATE NULL,
    ADD COLUMN `maintenance_priority` VARCHAR(30) NULL,
    ADD COLUMN `maintenance_request_type` VARCHAR(60) NULL,
    ADD COLUMN `ncr_priority` VARCHAR(30) NULL,
    ADD COLUMN `ncr_type` VARCHAR(60) NULL,
    ADD COLUMN `notification_channels` JSON NULL,
    ADD COLUMN `notification_template` VARCHAR(80) NULL,
    ADD COLUMN `notify_roles` JSON NULL,
    ADD COLUMN `notify_users` JSON NULL,
    ADD COLUMN `quantity_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `reference_number_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `root_cause_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `start_end_time_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `supervisor_pin_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `threshold_type` VARCHAR(40) NULL,
    ADD COLUMN `threshold_value` DECIMAL(18, 4) NULL,
    ADD COLUMN `trigger_notification` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `user_guidance` TEXT NULL;

-- CreateTable
CREATE TABLE `reason_code_assignments` (
    `assignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `reason_code_id` INTEGER NOT NULL,
    `module` VARCHAR(60) NOT NULL,
    `transaction_type` VARCHAR(60) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `reason_code_assignments_reason_code_id_idx`(`reason_code_id`),
    UNIQUE INDEX `reason_code_assignments_reason_code_id_module_transaction_ty_key`(`reason_code_id`, `module`, `transaction_type`),
    PRIMARY KEY (`assignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `reason_code_assignments` ADD CONSTRAINT `reason_code_assignments_reason_code_id_fkey` FOREIGN KEY (`reason_code_id`) REFERENCES `reason_codes`(`reason_code_id`) ON DELETE CASCADE ON UPDATE CASCADE;

