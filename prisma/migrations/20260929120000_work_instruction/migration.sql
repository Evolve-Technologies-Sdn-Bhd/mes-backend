-- Work Instruction.
-- Purely additive: 9 new tables, no change to any existing one. Steps, media,
-- safety and resources cascade from the instruction they describe; materials,
-- machines, units and products are referenced, never copied.

-- CreateTable
CREATE TABLE `work_instructions` (
    `work_instruction_id` INTEGER NOT NULL AUTO_INCREMENT,
    `instruction_code` VARCHAR(40) NOT NULL,
    `instruction_name` VARCHAR(160) NOT NULL,
    `instruction_type` VARCHAR(40) NOT NULL,
    `description` TEXT NULL,
    `lifecycle_status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `current_revision` VARCHAR(30) NULL,
    `revision_status` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `work_instructions_instruction_code_key`(`instruction_code`),
    PRIMARY KEY (`work_instruction_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_steps` (
    `step_id` INTEGER NOT NULL AUTO_INCREMENT,
    `instruction_id` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL,
    `step_title` VARCHAR(160) NOT NULL,
    `instruction` TEXT NOT NULL,
    `expected_duration` DECIMAL(10, 2) NULL,
    `duration_uom_id` INTEGER NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,

    INDEX `work_instruction_steps_instruction_id_idx`(`instruction_id`),
    UNIQUE INDEX `work_instruction_steps_instruction_id_sequence_key`(`instruction_id`, `sequence`),
    PRIMARY KEY (`step_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_media` (
    `media_id` INTEGER NOT NULL AUTO_INCREMENT,
    `step_id` INTEGER NOT NULL,
    `media_type` VARCHAR(30) NOT NULL,
    `file_name` VARCHAR(255) NULL,
    `file_type` VARCHAR(100) NULL,
    `content` LONGTEXT NULL,
    `caption` VARCHAR(255) NULL,
    `display_sequence` INTEGER NOT NULL DEFAULT 1,

    INDEX `work_instruction_media_step_id_idx`(`step_id`),
    PRIMARY KEY (`media_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_safety` (
    `safety_id` INTEGER NOT NULL AUTO_INCREMENT,
    `step_id` INTEGER NOT NULL,
    `requirement_type` VARCHAR(40) NOT NULL,
    `safety_level` VARCHAR(30) NOT NULL,
    `description` TEXT NULL,
    `acknowledgement_required` BOOLEAN NOT NULL DEFAULT true,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `work_instruction_safety_step_id_idx`(`step_id`),
    PRIMARY KEY (`safety_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_resources` (
    `resource_id` INTEGER NOT NULL AUTO_INCREMENT,
    `step_id` INTEGER NOT NULL,
    `resource_type` VARCHAR(30) NOT NULL,
    `material_id` INTEGER NULL,
    `equipment_id` INTEGER NULL,
    `resource_name` VARCHAR(160) NOT NULL,
    `required_quantity` DECIMAL(18, 4) NULL,
    `uom_id` INTEGER NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `work_instruction_resources_step_id_idx`(`step_id`),
    PRIMARY KEY (`resource_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_trainings` (
    `training_id` INTEGER NOT NULL AUTO_INCREMENT,
    `instruction_id` INTEGER NOT NULL,
    `skill` VARCHAR(120) NOT NULL,
    `minimum_skill_level` VARCHAR(30) NULL,
    `certification_required` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `work_instruction_trainings_instruction_id_idx`(`instruction_id`),
    PRIMARY KEY (`training_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_assignments` (
    `assignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `instruction_id` INTEGER NOT NULL,
    `assignment_type` VARCHAR(40) NOT NULL,
    `product_id` INTEGER NULL,
    `equipment_id` INTEGER NULL,
    `reference` VARCHAR(200) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `work_instruction_assignments_instruction_id_idx`(`instruction_id`),
    PRIMARY KEY (`assignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_revisions` (
    `revision_id` INTEGER NOT NULL AUTO_INCREMENT,
    `instruction_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(30) NOT NULL,
    `description` TEXT NULL,
    `created_by` VARCHAR(100) NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `work_instruction_revisions_instruction_id_idx`(`instruction_id`),
    UNIQUE INDEX `work_instruction_revisions_instruction_id_revision_no_key`(`instruction_id`, `revision_no`),
    PRIMARY KEY (`revision_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_instruction_events` (
    `event_id` INTEGER NOT NULL AUTO_INCREMENT,
    `instruction_id` INTEGER NOT NULL,
    `occurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `previous_status` VARCHAR(40) NULL,
    `new_status` VARCHAR(40) NOT NULL,
    `changed_by` VARCHAR(100) NULL,
    `reason` VARCHAR(255) NULL,

    INDEX `work_instruction_events_instruction_id_idx`(`instruction_id`),
    PRIMARY KEY (`event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `work_instruction_steps` ADD CONSTRAINT `work_instruction_steps_instruction_id_fkey` FOREIGN KEY (`instruction_id`) REFERENCES `work_instructions`(`work_instruction_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_steps` ADD CONSTRAINT `work_instruction_steps_duration_uom_id_fkey` FOREIGN KEY (`duration_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_media` ADD CONSTRAINT `work_instruction_media_step_id_fkey` FOREIGN KEY (`step_id`) REFERENCES `work_instruction_steps`(`step_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_safety` ADD CONSTRAINT `work_instruction_safety_step_id_fkey` FOREIGN KEY (`step_id`) REFERENCES `work_instruction_steps`(`step_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_resources` ADD CONSTRAINT `work_instruction_resources_step_id_fkey` FOREIGN KEY (`step_id`) REFERENCES `work_instruction_steps`(`step_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_resources` ADD CONSTRAINT `work_instruction_resources_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_resources` ADD CONSTRAINT `work_instruction_resources_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_resources` ADD CONSTRAINT `work_instruction_resources_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_trainings` ADD CONSTRAINT `work_instruction_trainings_instruction_id_fkey` FOREIGN KEY (`instruction_id`) REFERENCES `work_instructions`(`work_instruction_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_assignments` ADD CONSTRAINT `work_instruction_assignments_instruction_id_fkey` FOREIGN KEY (`instruction_id`) REFERENCES `work_instructions`(`work_instruction_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_assignments` ADD CONSTRAINT `work_instruction_assignments_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_assignments` ADD CONSTRAINT `work_instruction_assignments_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_revisions` ADD CONSTRAINT `work_instruction_revisions_instruction_id_fkey` FOREIGN KEY (`instruction_id`) REFERENCES `work_instructions`(`work_instruction_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_instruction_events` ADD CONSTRAINT `work_instruction_events_instruction_id_fkey` FOREIGN KEY (`instruction_id`) REFERENCES `work_instructions`(`work_instruction_id`) ON DELETE CASCADE ON UPDATE CASCADE;

