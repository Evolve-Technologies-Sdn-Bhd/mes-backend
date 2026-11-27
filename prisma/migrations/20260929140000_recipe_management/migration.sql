-- Recipe Management.
-- Purely additive: 7 new tables, no change to any existing one. Formulas,
-- ingredients, steps and parameters cascade from the recipe they belong to;
-- materials, machines, products and units are referenced, never copied.

-- CreateTable
CREATE TABLE `recipes` (
    `recipe_id` INTEGER NOT NULL AUTO_INCREMENT,
    `recipe_code` VARCHAR(40) NOT NULL,
    `recipe_name` VARCHAR(160) NOT NULL,
    `product_id` INTEGER NULL,
    `recipe_type` VARCHAR(40) NOT NULL,
    `description` TEXT NULL,
    `lifecycle_status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `current_revision` VARCHAR(30) NULL,
    `revision_status` VARCHAR(30) NULL,
    `batch_size` DECIMAL(18, 4) NULL,
    `batch_uom_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `recipes_recipe_code_key`(`recipe_code`),
    INDEX `recipes_product_id_idx`(`product_id`),
    PRIMARY KEY (`recipe_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `recipe_revisions` (
    `recipe_revision_id` INTEGER NOT NULL AUTO_INCREMENT,
    `recipe_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(30) NOT NULL,
    `description` TEXT NULL,
    `created_by` VARCHAR(100) NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `batch_size` DECIMAL(18, 4) NULL,
    `batch_uom_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `recipe_revisions_recipe_id_idx`(`recipe_id`),
    UNIQUE INDEX `recipe_revisions_recipe_id_revision_no_key`(`recipe_id`, `revision_no`),
    PRIMARY KEY (`recipe_revision_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `recipe_formulas` (
    `formula_id` INTEGER NOT NULL AUTO_INCREMENT,
    `recipe_id` INTEGER NOT NULL,
    `formula_name` VARCHAR(160) NOT NULL,
    `total_quantity` DECIMAL(18, 4) NOT NULL,
    `uom_id` INTEGER NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `recipe_formulas_recipe_id_idx`(`recipe_id`),
    PRIMARY KEY (`formula_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `recipe_ingredients` (
    `ingredient_id` INTEGER NOT NULL AUTO_INCREMENT,
    `formula_id` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL,
    `material_id` INTEGER NOT NULL,
    `required_quantity` DECIMAL(18, 4) NOT NULL,
    `percentage` DECIMAL(9, 4) NULL,
    `uom_id` INTEGER NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,

    INDEX `recipe_ingredients_formula_id_idx`(`formula_id`),
    PRIMARY KEY (`ingredient_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `recipe_process_steps` (
    `recipe_step_id` INTEGER NOT NULL AUTO_INCREMENT,
    `recipe_id` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL,
    `step_code` VARCHAR(40) NOT NULL,
    `step_name` VARCHAR(160) NOT NULL,
    `expected_duration` DECIMAL(10, 2) NULL,
    `duration_uom_id` INTEGER NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',

    INDEX `recipe_process_steps_recipe_id_idx`(`recipe_id`),
    UNIQUE INDEX `recipe_process_steps_recipe_id_sequence_key`(`recipe_id`, `sequence`),
    PRIMARY KEY (`recipe_step_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `recipe_parameters` (
    `parameter_id` INTEGER NOT NULL AUTO_INCREMENT,
    `step_id` INTEGER NOT NULL,
    `parameter_name` VARCHAR(120) NOT NULL,
    `parameter_type` VARCHAR(30) NOT NULL,
    `target_value` DECIMAL(18, 4) NULL,
    `uom_id` INTEGER NULL,
    `lower_limit` DECIMAL(18, 4) NULL,
    `upper_limit` DECIMAL(18, 4) NULL,
    `warning_lower` DECIMAL(18, 4) NULL,
    `warning_upper` DECIMAL(18, 4) NULL,
    `text_value` VARCHAR(200) NULL,
    `equipment_id` INTEGER NULL,
    `machine_parameter` VARCHAR(80) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `recipe_parameters_step_id_idx`(`step_id`),
    PRIMARY KEY (`parameter_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `recipe_events` (
    `recipe_event_id` INTEGER NOT NULL AUTO_INCREMENT,
    `recipe_id` INTEGER NOT NULL,
    `occurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `previous_status` VARCHAR(40) NULL,
    `new_status` VARCHAR(40) NOT NULL,
    `changed_by` VARCHAR(100) NULL,
    `reason` VARCHAR(255) NULL,

    INDEX `recipe_events_recipe_id_idx`(`recipe_id`),
    PRIMARY KEY (`recipe_event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `recipes` ADD CONSTRAINT `recipes_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipes` ADD CONSTRAINT `recipes_batch_uom_id_fkey` FOREIGN KEY (`batch_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_revisions` ADD CONSTRAINT `recipe_revisions_recipe_id_fkey` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`recipe_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_revisions` ADD CONSTRAINT `recipe_revisions_batch_uom_id_fkey` FOREIGN KEY (`batch_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_formulas` ADD CONSTRAINT `recipe_formulas_recipe_id_fkey` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`recipe_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_formulas` ADD CONSTRAINT `recipe_formulas_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_ingredients` ADD CONSTRAINT `recipe_ingredients_formula_id_fkey` FOREIGN KEY (`formula_id`) REFERENCES `recipe_formulas`(`formula_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_ingredients` ADD CONSTRAINT `recipe_ingredients_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_ingredients` ADD CONSTRAINT `recipe_ingredients_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_process_steps` ADD CONSTRAINT `recipe_process_steps_recipe_id_fkey` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`recipe_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_process_steps` ADD CONSTRAINT `recipe_process_steps_duration_uom_id_fkey` FOREIGN KEY (`duration_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_parameters` ADD CONSTRAINT `recipe_parameters_step_id_fkey` FOREIGN KEY (`step_id`) REFERENCES `recipe_process_steps`(`recipe_step_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_parameters` ADD CONSTRAINT `recipe_parameters_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_parameters` ADD CONSTRAINT `recipe_parameters_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `recipe_events` ADD CONSTRAINT `recipe_events_recipe_id_fkey` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`recipe_id`) ON DELETE CASCADE ON UPDATE CASCADE;

