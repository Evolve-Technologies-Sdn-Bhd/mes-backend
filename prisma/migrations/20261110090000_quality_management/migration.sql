-- CreateTable
CREATE TABLE `quality_plans` (
    `quality_plan_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_code` VARCHAR(30) NOT NULL,
    `plan_name` VARCHAR(150) NOT NULL,
    `plan_type` VARCHAR(20) NOT NULL,
    `description` TEXT NULL,
    `assignment_type` VARCHAR(30) NOT NULL,
    `product_id` INTEGER NULL,
    `material_id` INTEGER NULL,
    `work_center_id` INTEGER NULL,
    `operation_code` VARCHAR(40) NULL,
    `revision_no` VARCHAR(20) NOT NULL,
    `revision_description` TEXT NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `owner` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `quality_plans_plan_code_key`(`plan_code`),
    PRIMARY KEY (`quality_plan_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quality_stages` (
    `quality_stage_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `stage_code` VARCHAR(30) NOT NULL,
    `stage_name` VARCHAR(150) NOT NULL,
    `stage_type` VARCHAR(20) NOT NULL,
    `sequence` INTEGER NOT NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `sampling_method` VARCHAR(20) NOT NULL,
    `sample_size` INTEGER NULL,
    `sample_percentage` DECIMAL(6, 2) NULL,
    `aql` DECIMAL(6, 2) NULL,
    `inspection_level` VARCHAR(10) NULL,
    `acceptance_no` INTEGER NULL,
    `rejection_no` INTEGER NULL,
    `frequency` VARCHAR(30) NOT NULL,
    `frequency_interval` INTEGER NULL,
    `required_before_production` BOOLEAN NOT NULL DEFAULT false,
    `required_before_completion` BOOLEAN NOT NULL DEFAULT false,
    `stop_on_failure` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',

    UNIQUE INDEX `quality_stages_stage_code_key`(`stage_code`),
    INDEX `quality_stages_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`quality_stage_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quality_characteristics` (
    `quality_characteristic_id` INTEGER NOT NULL AUTO_INCREMENT,
    `stage_id` INTEGER NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `data_type` VARCHAR(20) NOT NULL,
    `measurement_type` VARCHAR(30) NOT NULL,
    `criticality` VARCHAR(20) NOT NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `criteria_type` VARCHAR(20) NULL,
    `target` DECIMAL(18, 6) NULL,
    `lower_limit` DECIMAL(18, 6) NULL,
    `upper_limit` DECIMAL(18, 6) NULL,
    `uom_code` VARCHAR(20) NULL,
    `acceptance_rule` VARCHAR(40) NULL,
    `expected_result` VARCHAR(80) NULL,
    `allowed_results` JSON NULL,
    `method_type` VARCHAR(30) NULL,
    `procedure` TEXT NULL,
    `equipment_required` BOOLEAN NOT NULL DEFAULT false,
    `equipment_type` VARCHAR(60) NULL,
    `specific_asset_required` BOOLEAN NOT NULL DEFAULT false,
    `asset_id` INTEGER NULL,
    `calibration_required` BOOLEAN NOT NULL DEFAULT false,
    `failure_condition` VARCHAR(80) NULL,
    `reaction_action` VARCHAR(40) NULL,
    `stop_operation` BOOLEAN NOT NULL DEFAULT false,
    `create_ncr` BOOLEAN NOT NULL DEFAULT false,
    `create_hold` BOOLEAN NOT NULL DEFAULT false,
    `notification_required` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',

    INDEX `quality_characteristics_stage_id_idx`(`stage_id`),
    UNIQUE INDEX `quality_characteristics_stage_id_code_key`(`stage_id`, `code`),
    PRIMARY KEY (`quality_characteristic_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quality_validations` (
    `quality_validation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(20) NOT NULL,
    `validation` VARCHAR(60) NOT NULL,
    `result` VARCHAR(10) NOT NULL,
    `issues` INTEGER NOT NULL DEFAULT 0,
    `details` TEXT NULL,
    `validated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quality_validations_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`quality_validation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quality_approvals` (
    `quality_approval_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(20) NOT NULL,
    `review_stage` VARCHAR(40) NOT NULL,
    `reviewer` VARCHAR(100) NULL,
    `decision` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `remarks` TEXT NULL,
    `decided_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quality_approvals_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`quality_approval_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quality_plan_histories` (
    `quality_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(20) NOT NULL,
    `previous_status` VARCHAR(20) NOT NULL,
    `new_status` VARCHAR(20) NOT NULL,
    `reason` VARCHAR(120) NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quality_plan_histories_plan_id_idx`(`plan_id`),
    PRIMARY KEY (`quality_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `quality_stages` ADD CONSTRAINT `quality_stages_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `quality_plans`(`quality_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quality_characteristics` ADD CONSTRAINT `quality_characteristics_stage_id_fkey` FOREIGN KEY (`stage_id`) REFERENCES `quality_stages`(`quality_stage_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quality_validations` ADD CONSTRAINT `quality_validations_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `quality_plans`(`quality_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quality_approvals` ADD CONSTRAINT `quality_approvals_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `quality_plans`(`quality_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quality_plan_histories` ADD CONSTRAINT `quality_plan_histories_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `quality_plans`(`quality_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

