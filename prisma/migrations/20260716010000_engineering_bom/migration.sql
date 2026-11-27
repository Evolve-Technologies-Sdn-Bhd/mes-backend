-- CreateTable: BOM header
CREATE TABLE `bom_lists` (
    `bom_list_id` INTEGER NOT NULL AUTO_INCREMENT,
    `bom_no` VARCHAR(50) NOT NULL,
    `bom_name` VARCHAR(150) NOT NULL,
    `product_code` VARCHAR(50) NULL,
    `product_name` VARCHAR(150) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `bom_lists_bom_no_key`(`bom_no`),
    PRIMARY KEY (`bom_list_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: BOM parts (self-referencing hierarchy)
CREATE TABLE `bom_parts` (
    `bom_part_id` INTEGER NOT NULL AUTO_INCREMENT,
    `bom_list_id` INTEGER NOT NULL,
    `material_id` INTEGER NULL,
    `part_no` VARCHAR(50) NULL,
    `part_name` VARCHAR(150) NULL,
    `quantity` DECIMAL(10, 4) NOT NULL,
    `uom` VARCHAR(20) NULL,
    `description` TEXT NULL,
    `level` INTEGER NOT NULL DEFAULT 1,
    `parent_part_id` INTEGER NULL,

    INDEX `bom_parts_bom_list_id_idx`(`bom_list_id`),
    PRIMARY KEY (`bom_part_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: drawing revisions
CREATE TABLE `bom_revisions` (
    `bom_revision_id` INTEGER NOT NULL AUTO_INCREMENT,
    `bom_list_id` INTEGER NOT NULL,
    `rev_no` VARCHAR(30) NOT NULL,
    `drawing` LONGTEXT NULL,
    `file_name` VARCHAR(255) NULL,
    `file_type` VARCHAR(100) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `bom_revisions_bom_list_id_idx`(`bom_list_id`),
    PRIMARY KEY (`bom_revision_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `bom_parts` ADD CONSTRAINT `bom_parts_bom_list_id_fkey` FOREIGN KEY (`bom_list_id`) REFERENCES `bom_lists`(`bom_list_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `bom_parts` ADD CONSTRAINT `bom_parts_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `bom_parts` ADD CONSTRAINT `bom_parts_parent_part_id_fkey` FOREIGN KEY (`parent_part_id`) REFERENCES `bom_parts`(`bom_part_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `bom_revisions` ADD CONSTRAINT `bom_revisions_bom_list_id_fkey` FOREIGN KEY (`bom_list_id`) REFERENCES `bom_lists`(`bom_list_id`) ON DELETE CASCADE ON UPDATE CASCADE;
