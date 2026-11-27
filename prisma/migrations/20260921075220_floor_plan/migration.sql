-- CreateTable
CREATE TABLE `floor_plans` (
    `floor_plan_id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `organization_unit_id` INTEGER NULL,
    `width` INTEGER NOT NULL DEFAULT 1200,
    `height` INTEGER NOT NULL DEFAULT 800,
    `grid_size` INTEGER NOT NULL DEFAULT 20,
    `background_image` LONGTEXT NULL,
    `background_opacity` INTEGER NOT NULL DEFAULT 60,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`floor_plan_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `floor_plan_items` (
    `floor_plan_item_id` INTEGER NOT NULL AUTO_INCREMENT,
    `floor_plan_id` INTEGER NOT NULL,
    `kind` ENUM('Zone', 'Wall', 'Label', 'Machine') NOT NULL,
    `label` VARCHAR(150) NULL,
    `x` INTEGER NOT NULL,
    `y` INTEGER NOT NULL,
    `w` INTEGER NOT NULL DEFAULT 100,
    `h` INTEGER NOT NULL DEFAULT 80,
    `rotation` INTEGER NOT NULL DEFAULT 0,
    `color` VARCHAR(20) NULL,
    `equipment_id` INTEGER NULL,
    `z` INTEGER NOT NULL DEFAULT 0,

    INDEX `floor_plan_items_floor_plan_id_idx`(`floor_plan_id`),
    INDEX `floor_plan_items_equipment_id_idx`(`equipment_id`),
    PRIMARY KEY (`floor_plan_item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `floor_plans` ADD CONSTRAINT `floor_plans_organization_unit_id_fkey` FOREIGN KEY (`organization_unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `floor_plan_items` ADD CONSTRAINT `floor_plan_items_floor_plan_id_fkey` FOREIGN KEY (`floor_plan_id`) REFERENCES `floor_plans`(`floor_plan_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `floor_plan_items` ADD CONSTRAINT `floor_plan_items_equipment_id_fkey` FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;
