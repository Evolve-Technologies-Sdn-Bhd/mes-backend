-- CreateTable
CREATE TABLE `product_revisions` (
    `product_revision_id` INTEGER NOT NULL AUTO_INCREMENT,
    `product_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(30) NOT NULL,
    `current_released_revision` VARCHAR(30) NULL,
    `revision_type` VARCHAR(60) NOT NULL,
    `description` TEXT NULL,
    `change_reference` VARCHAR(80) NULL,
    `reason_for_revision` TEXT NULL,
    `remarks` TEXT NULL,
    `engineering_status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,
    `released_at` DATETIME(3) NULL,

    INDEX `product_revisions_product_id_idx`(`product_id`),
    UNIQUE INDEX `product_revisions_product_id_revision_no_key`(`product_id`, `revision_no`),
    PRIMARY KEY (`product_revision_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_configurations` (
    `product_configuration_id` INTEGER NOT NULL AUTO_INCREMENT,
    `revision_id` INTEGER NOT NULL,
    `configuration_code` VARCHAR(40) NOT NULL,
    `configuration_name` VARCHAR(160) NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `description` TEXT NULL,
    `bom_revision_id` INTEGER NULL,
    `routing_revision_id` INTEGER NULL,
    `recipe_revision_id` INTEGER NULL,
    `work_instruction_revision_id` INTEGER NULL,
    `plant_id` INTEGER NULL,
    `variant_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_configurations_configuration_code_key`(`configuration_code`),
    INDEX `product_configurations_revision_id_idx`(`revision_id`),
    PRIMARY KEY (`product_configuration_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_drawings` (
    `product_drawing_id` INTEGER NOT NULL AUTO_INCREMENT,
    `revision_id` INTEGER NOT NULL,
    `configuration_id` INTEGER NULL,
    `drawing_number` VARCHAR(60) NOT NULL,
    `drawing_revision` VARCHAR(30) NOT NULL,
    `drawing_type` VARCHAR(40) NOT NULL,
    `document_reference` VARCHAR(120) NULL,
    `drawing_title` VARCHAR(200) NOT NULL,
    `bom_revision_id` INTEGER NULL,
    `routing_revision_id` INTEGER NULL,
    `recipe_revision_id` INTEGER NULL,
    `work_instruction_revision_id` INTEGER NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_drawings_revision_id_idx`(`revision_id`),
    UNIQUE INDEX `product_drawings_revision_id_drawing_number_drawing_revision_key`(`revision_id`, `drawing_number`, `drawing_revision`),
    PRIMARY KEY (`product_drawing_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_effectivities` (
    `product_effectivity_id` INTEGER NOT NULL AUTO_INCREMENT,
    `revision_id` INTEGER NOT NULL,
    `configuration_id` INTEGER NULL,
    `effectivity_type` VARCHAR(40) NOT NULL,
    `plant_id` INTEGER NULL,
    `variant_id` INTEGER NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `priority` INTEGER NOT NULL DEFAULT 1,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_effectivities_revision_id_idx`(`revision_id`),
    PRIMARY KEY (`product_effectivity_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_approvals` (
    `product_approval_id` INTEGER NOT NULL AUTO_INCREMENT,
    `revision_id` INTEGER NOT NULL,
    `step` INTEGER NOT NULL,
    `approver_name` VARCHAR(120) NOT NULL,
    `approver_role` VARCHAR(80) NULL,
    `decision` VARCHAR(40) NOT NULL DEFAULT 'Pending',
    `comment` TEXT NULL,
    `action_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_approvals_revision_id_idx`(`revision_id`),
    UNIQUE INDEX `product_approvals_revision_id_step_key`(`revision_id`, `step`),
    PRIMARY KEY (`product_approval_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_status_histories` (
    `product_status_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `revision_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(30) NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `changed_by` VARCHAR(100) NULL,
    `remarks` TEXT NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_status_histories_revision_id_idx`(`revision_id`),
    PRIMARY KEY (`product_status_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `product_revisions` ADD CONSTRAINT `product_revisions_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_configurations` ADD CONSTRAINT `product_configurations_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `product_revisions`(`product_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_configurations` ADD CONSTRAINT `product_configurations_bom_revision_id_fkey` FOREIGN KEY (`bom_revision_id`) REFERENCES `product_bom_revisions`(`product_bom_revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_configurations` ADD CONSTRAINT `product_configurations_routing_revision_id_fkey` FOREIGN KEY (`routing_revision_id`) REFERENCES `routing_revisions`(`routing_revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_configurations` ADD CONSTRAINT `product_configurations_recipe_revision_id_fkey` FOREIGN KEY (`recipe_revision_id`) REFERENCES `recipe_revisions`(`recipe_revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_configurations` ADD CONSTRAINT `product_configurations_work_instruction_revision_id_fkey` FOREIGN KEY (`work_instruction_revision_id`) REFERENCES `work_instruction_revisions`(`revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_configurations` ADD CONSTRAINT `product_configurations_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_configurations` ADD CONSTRAINT `product_configurations_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`variant_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_drawings` ADD CONSTRAINT `product_drawings_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `product_revisions`(`product_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_drawings` ADD CONSTRAINT `product_drawings_configuration_id_fkey` FOREIGN KEY (`configuration_id`) REFERENCES `product_configurations`(`product_configuration_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_drawings` ADD CONSTRAINT `product_drawings_bom_revision_id_fkey` FOREIGN KEY (`bom_revision_id`) REFERENCES `product_bom_revisions`(`product_bom_revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_drawings` ADD CONSTRAINT `product_drawings_routing_revision_id_fkey` FOREIGN KEY (`routing_revision_id`) REFERENCES `routing_revisions`(`routing_revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_drawings` ADD CONSTRAINT `product_drawings_recipe_revision_id_fkey` FOREIGN KEY (`recipe_revision_id`) REFERENCES `recipe_revisions`(`recipe_revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_drawings` ADD CONSTRAINT `product_drawings_work_instruction_revision_id_fkey` FOREIGN KEY (`work_instruction_revision_id`) REFERENCES `work_instruction_revisions`(`revision_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_effectivities` ADD CONSTRAINT `product_effectivities_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `product_revisions`(`product_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_effectivities` ADD CONSTRAINT `product_effectivities_configuration_id_fkey` FOREIGN KEY (`configuration_id`) REFERENCES `product_configurations`(`product_configuration_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_effectivities` ADD CONSTRAINT `product_effectivities_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_effectivities` ADD CONSTRAINT `product_effectivities_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`variant_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_approvals` ADD CONSTRAINT `product_approvals_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `product_revisions`(`product_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_status_histories` ADD CONSTRAINT `product_status_histories_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `product_revisions`(`product_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

