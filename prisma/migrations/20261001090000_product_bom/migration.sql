-- CreateTable
CREATE TABLE `product_boms` (
    `product_bom_id` INTEGER NOT NULL AUTO_INCREMENT,
    `bom_code` VARCHAR(40) NOT NULL,
    `bom_name` VARCHAR(160) NOT NULL,
    `product_id` INTEGER NULL,
    `description` TEXT NULL,
    `bom_type` VARCHAR(30) NOT NULL,
    `lifecycle_status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `current_revision` VARCHAR(30) NULL,
    `plant_id` INTEGER NULL,
    `base_quantity` DECIMAL(18, 4) NOT NULL DEFAULT 1,
    `base_uom_id` INTEGER NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `approval_status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `product_boms_bom_code_key`(`bom_code`),
    INDEX `product_boms_product_id_idx`(`product_id`),
    PRIMARY KEY (`product_bom_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_revisions` (
    `product_bom_revision_id` INTEGER NOT NULL AUTO_INCREMENT,
    `bom_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(30) NOT NULL,
    `base_quantity` DECIMAL(18, 4) NOT NULL DEFAULT 1,
    `base_uom_id` INTEGER NULL,
    `plant_id` INTEGER NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `approval_status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
    `description` TEXT NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_bom_revisions_bom_id_idx`(`bom_id`),
    UNIQUE INDEX `product_bom_revisions_bom_id_revision_no_key`(`bom_id`, `revision_no`),
    PRIMARY KEY (`product_bom_revision_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_components` (
    `product_bom_component_id` INTEGER NOT NULL AUTO_INCREMENT,
    `revision_id` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL,
    `component_type` VARCHAR(30) NOT NULL,
    `material_id` INTEGER NULL,
    `product_id` INTEGER NULL,
    `component_name` VARCHAR(160) NOT NULL,
    `description` TEXT NULL,
    `required_quantity` DECIMAL(18, 4) NOT NULL,
    `uom_id` INTEGER NULL,
    `issue_method` VARCHAR(30) NOT NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `cost_source` VARCHAR(60) NULL,
    `cost_version` VARCHAR(40) NULL,
    `unit_cost` DECIMAL(18, 4) NULL,
    `currency` VARCHAR(10) NULL,
    `cost_effective_date` DATE NULL,

    INDEX `product_bom_components_revision_id_idx`(`revision_id`),
    UNIQUE INDEX `product_bom_components_revision_id_sequence_key`(`revision_id`, `sequence`),
    PRIMARY KEY (`product_bom_component_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_scraps` (
    `product_bom_scrap_id` INTEGER NOT NULL AUTO_INCREMENT,
    `component_id` INTEGER NOT NULL,
    `scrap_method` VARCHAR(30) NOT NULL,
    `scrap_percentage` DECIMAL(9, 4) NULL,
    `fixed_scrap_quantity` DECIMAL(18, 4) NULL,

    UNIQUE INDEX `product_bom_scraps_component_id_key`(`component_id`),
    PRIMARY KEY (`product_bom_scrap_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_effectivities` (
    `product_bom_effectivity_id` INTEGER NOT NULL AUTO_INCREMENT,
    `component_id` INTEGER NOT NULL,
    `plant_id` INTEGER NULL,
    `product_variant` VARCHAR(80) NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',

    INDEX `product_bom_effectivities_component_id_idx`(`component_id`),
    PRIMARY KEY (`product_bom_effectivity_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_substitutes` (
    `product_bom_substitute_id` INTEGER NOT NULL AUTO_INCREMENT,
    `component_id` INTEGER NOT NULL,
    `substitute_material_id` INTEGER NULL,
    `substitute_product_id` INTEGER NULL,
    `substitute_name` VARCHAR(160) NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 1,
    `substitution_ratio` DECIMAL(18, 4) NOT NULL DEFAULT 1,
    `approval_required` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',

    INDEX `product_bom_substitutes_component_id_idx`(`component_id`),
    PRIMARY KEY (`product_bom_substitute_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_alternatives` (
    `product_bom_alternative_id` INTEGER NOT NULL AUTO_INCREMENT,
    `primary_revision_id` INTEGER NOT NULL,
    `alternative_revision_id` INTEGER NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 1,
    `usage_condition` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',

    UNIQUE INDEX `product_bom_alternatives_primary_revision_id_alternative_rev_key`(`primary_revision_id`, `alternative_revision_id`),
    PRIMARY KEY (`product_bom_alternative_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_recoveries` (
    `product_bom_recovery_id` INTEGER NOT NULL AUTO_INCREMENT,
    `component_id` INTEGER NOT NULL,
    `output_classification` VARCHAR(40) NOT NULL,
    `expected_quantity` DECIMAL(18, 4) NOT NULL,
    `uom_id` INTEGER NULL,
    `recovery_percentage` DECIMAL(9, 4) NULL,
    `inspection_required` BOOLEAN NOT NULL DEFAULT false,
    `disposition_rule` VARCHAR(40) NOT NULL,
    `destination` VARCHAR(120) NULL,

    INDEX `product_bom_recoveries_component_id_idx`(`component_id`),
    PRIMARY KEY (`product_bom_recovery_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_bom_histories` (
    `product_bom_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `bom_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(30) NULL,
    `bom_type` VARCHAR(30) NULL,
    `previous_status` VARCHAR(30) NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `changed_by` VARCHAR(100) NULL,
    `remarks` TEXT NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_bom_histories_bom_id_idx`(`bom_id`),
    PRIMARY KEY (`product_bom_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `product_boms` ADD CONSTRAINT `product_boms_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_boms` ADD CONSTRAINT `product_boms_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_boms` ADD CONSTRAINT `product_boms_base_uom_id_fkey` FOREIGN KEY (`base_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_revisions` ADD CONSTRAINT `product_bom_revisions_bom_id_fkey` FOREIGN KEY (`bom_id`) REFERENCES `product_boms`(`product_bom_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_revisions` ADD CONSTRAINT `product_bom_revisions_base_uom_id_fkey` FOREIGN KEY (`base_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_revisions` ADD CONSTRAINT `product_bom_revisions_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_components` ADD CONSTRAINT `product_bom_components_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `product_bom_revisions`(`product_bom_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_components` ADD CONSTRAINT `product_bom_components_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_components` ADD CONSTRAINT `product_bom_components_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_components` ADD CONSTRAINT `product_bom_components_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_scraps` ADD CONSTRAINT `product_bom_scraps_component_id_fkey` FOREIGN KEY (`component_id`) REFERENCES `product_bom_components`(`product_bom_component_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_effectivities` ADD CONSTRAINT `product_bom_effectivities_component_id_fkey` FOREIGN KEY (`component_id`) REFERENCES `product_bom_components`(`product_bom_component_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_effectivities` ADD CONSTRAINT `product_bom_effectivities_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_substitutes` ADD CONSTRAINT `product_bom_substitutes_component_id_fkey` FOREIGN KEY (`component_id`) REFERENCES `product_bom_components`(`product_bom_component_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_substitutes` ADD CONSTRAINT `product_bom_substitutes_substitute_material_id_fkey` FOREIGN KEY (`substitute_material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_substitutes` ADD CONSTRAINT `product_bom_substitutes_substitute_product_id_fkey` FOREIGN KEY (`substitute_product_id`) REFERENCES `products`(`product_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_alternatives` ADD CONSTRAINT `product_bom_alternatives_primary_revision_id_fkey` FOREIGN KEY (`primary_revision_id`) REFERENCES `product_bom_revisions`(`product_bom_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_alternatives` ADD CONSTRAINT `product_bom_alternatives_alternative_revision_id_fkey` FOREIGN KEY (`alternative_revision_id`) REFERENCES `product_bom_revisions`(`product_bom_revision_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_recoveries` ADD CONSTRAINT `product_bom_recoveries_component_id_fkey` FOREIGN KEY (`component_id`) REFERENCES `product_bom_components`(`product_bom_component_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_recoveries` ADD CONSTRAINT `product_bom_recoveries_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_bom_histories` ADD CONSTRAINT `product_bom_histories_bom_id_fkey` FOREIGN KEY (`bom_id`) REFERENCES `product_boms`(`product_bom_id`) ON DELETE CASCADE ON UPDATE CASCADE;

