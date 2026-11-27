-- Routing Management.
-- Purely additive: 10 new tables, no change to any existing one. Operations,
-- resources, times, materials, outputs, checkpoints and instruction
-- assignments all cascade from the routing; products, materials, machines,
-- units and work instructions are referenced, never copied.

-- CreateTable
CREATE TABLE `routings` (
    `routing_id` INTEGER NOT NULL AUTO_INCREMENT,
    `routing_code` VARCHAR(40) NOT NULL,
    `routing_name` VARCHAR(160) NOT NULL,
    `product_id` INTEGER NULL,
    `description` TEXT NULL,
    `plant_id` INTEGER NULL,
    `base_quantity` DECIMAL(18, 4) NOT NULL DEFAULT 1,
    `base_uom_id` INTEGER NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `current_revision` VARCHAR(30) NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `routings_routing_code_key`(`routing_code`),
    INDEX `routings_product_id_idx`(`product_id`),
    PRIMARY KEY (`routing_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_revisions` (
    `routing_revision_id` INTEGER NOT NULL AUTO_INCREMENT,
    `routing_id` INTEGER NOT NULL,
    `revision_no` VARCHAR(30) NOT NULL,
    `description` TEXT NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `routing_revisions_routing_id_idx`(`routing_id`),
    UNIQUE INDEX `routing_revisions_routing_id_revision_no_key`(`routing_id`, `revision_no`),
    PRIMARY KEY (`routing_revision_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_operations` (
    `operation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `routing_id` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL,
    `operation_code` VARCHAR(40) NOT NULL,
    `operation_name` VARCHAR(160) NOT NULL,
    `operation_type` VARCHAR(40) NOT NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `description` TEXT NULL,
    `remarks` TEXT NULL,

    INDEX `routing_operations_routing_id_idx`(`routing_id`),
    UNIQUE INDEX `routing_operations_routing_id_sequence_key`(`routing_id`, `sequence`),
    UNIQUE INDEX `routing_operations_routing_id_operation_code_key`(`routing_id`, `operation_code`),
    PRIMARY KEY (`operation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_relations` (
    `relation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `routing_id` INTEGER NOT NULL,
    `predecessor_id` INTEGER NOT NULL,
    `successor_id` INTEGER NOT NULL,
    `relation_type` VARCHAR(30) NOT NULL,
    `overlap_quantity` DECIMAL(18, 4) NULL,

    INDEX `routing_relations_routing_id_idx`(`routing_id`),
    UNIQUE INDEX `routing_relations_predecessor_id_successor_id_key`(`predecessor_id`, `successor_id`),
    PRIMARY KEY (`relation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_resources` (
    `routing_resource_id` INTEGER NOT NULL AUTO_INCREMENT,
    `operation_id` INTEGER NOT NULL,
    `resource_type` VARCHAR(30) NOT NULL,
    `equipment_id` INTEGER NULL,
    `org_unit_id` INTEGER NULL,
    `resource_name` VARCHAR(160) NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `required_quantity` DECIMAL(18, 4) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `routing_resources_operation_id_idx`(`operation_id`),
    PRIMARY KEY (`routing_resource_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_standard_times` (
    `standard_time_id` INTEGER NOT NULL AUTO_INCREMENT,
    `operation_id` INTEGER NOT NULL,
    `setup_time` DECIMAL(18, 4) NULL,
    `cycle_time` DECIMAL(18, 4) NULL,
    `labour_time` DECIMAL(18, 4) NULL,
    `queue_time` DECIMAL(18, 4) NULL,
    `wait_time` DECIMAL(18, 4) NULL,
    `move_time` DECIMAL(18, 4) NULL,
    `time_uom_id` INTEGER NULL,

    UNIQUE INDEX `routing_standard_times_operation_id_key`(`operation_id`),
    PRIMARY KEY (`standard_time_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_materials` (
    `routing_material_id` INTEGER NOT NULL AUTO_INCREMENT,
    `operation_id` INTEGER NOT NULL,
    `material_id` INTEGER NOT NULL,
    `issue_method` VARCHAR(40) NOT NULL,
    `issue_quantity` DECIMAL(18, 4) NULL,
    `uom_id` INTEGER NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `routing_materials_operation_id_idx`(`operation_id`),
    PRIMARY KEY (`routing_material_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_outputs` (
    `routing_output_id` INTEGER NOT NULL AUTO_INCREMENT,
    `operation_id` INTEGER NOT NULL,
    `output_type` VARCHAR(40) NOT NULL,
    `product_id` INTEGER NULL,
    `material_id` INTEGER NULL,
    `output_name` VARCHAR(160) NOT NULL,
    `expected_quantity` DECIMAL(18, 4) NULL,
    `uom_id` INTEGER NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `routing_outputs_operation_id_idx`(`operation_id`),
    PRIMARY KEY (`routing_output_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_checkpoints` (
    `checkpoint_id` INTEGER NOT NULL AUTO_INCREMENT,
    `operation_id` INTEGER NOT NULL,
    `checkpoint_type` VARCHAR(40) NOT NULL,
    `quality_plan` VARCHAR(60) NULL,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,
    `hold_on_failure` BOOLEAN NOT NULL DEFAULT true,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `routing_checkpoints_operation_id_idx`(`operation_id`),
    PRIMARY KEY (`checkpoint_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routing_instructions` (
    `routing_instruction_id` INTEGER NOT NULL AUTO_INCREMENT,
    `operation_id` INTEGER NOT NULL,
    `work_instruction_id` INTEGER NOT NULL,
    `instruction_revision` VARCHAR(30) NULL,
    `display_sequence` INTEGER NOT NULL DEFAULT 1,
    `mandatory` BOOLEAN NOT NULL DEFAULT true,

    INDEX `routing_instructions_operation_id_idx`(`operation_id`),
    UNIQUE INDEX `routing_instructions_operation_id_work_instruction_id_key`(`operation_id`, `work_instruction_id`),
    PRIMARY KEY (`routing_instruction_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `routings` ADD CONSTRAINT `routings_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routings` ADD CONSTRAINT `routings_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routings` ADD CONSTRAINT `routings_base_uom_id_fkey` FOREIGN KEY (`base_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_revisions` ADD CONSTRAINT `routing_revisions_routing_id_fkey` FOREIGN KEY (`routing_id`) REFERENCES `routings`(`routing_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_operations` ADD CONSTRAINT `routing_operations_routing_id_fkey` FOREIGN KEY (`routing_id`) REFERENCES `routings`(`routing_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_relations` ADD CONSTRAINT `routing_relations_routing_id_fkey` FOREIGN KEY (`routing_id`) REFERENCES `routings`(`routing_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_relations` ADD CONSTRAINT `routing_relations_predecessor_id_fkey` FOREIGN KEY (`predecessor_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_relations` ADD CONSTRAINT `routing_relations_successor_id_fkey` FOREIGN KEY (`successor_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_resources` ADD CONSTRAINT `routing_resources_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_resources` ADD CONSTRAINT `routing_resources_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_resources` ADD CONSTRAINT `routing_resources_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_standard_times` ADD CONSTRAINT `routing_standard_times_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_standard_times` ADD CONSTRAINT `routing_standard_times_time_uom_id_fkey` FOREIGN KEY (`time_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_materials` ADD CONSTRAINT `routing_materials_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_materials` ADD CONSTRAINT `routing_materials_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_materials` ADD CONSTRAINT `routing_materials_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_outputs` ADD CONSTRAINT `routing_outputs_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_outputs` ADD CONSTRAINT `routing_outputs_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_outputs` ADD CONSTRAINT `routing_outputs_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_outputs` ADD CONSTRAINT `routing_outputs_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_checkpoints` ADD CONSTRAINT `routing_checkpoints_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_instructions` ADD CONSTRAINT `routing_instructions_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `routing_operations`(`operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routing_instructions` ADD CONSTRAINT `routing_instructions_work_instruction_id_fkey` FOREIGN KEY (`work_instruction_id`) REFERENCES `work_instructions`(`work_instruction_id`) ON DELETE CASCADE ON UPDATE CASCADE;
