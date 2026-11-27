-- AlterTable
ALTER TABLE `organization_units` ADD COLUMN `description` TEXT NULL,
    ADD COLUMN `effective_to` DATE NULL;

-- CreateTable
CREATE TABLE `unit_addresses` (
    `unit_address_id` INTEGER NOT NULL AUTO_INCREMENT,
    `unit_id` INTEGER NOT NULL,
    `address_type` VARCHAR(40) NOT NULL,
    `address_line1` VARCHAR(255) NULL,
    `address_line2` VARCHAR(255) NULL,
    `city` VARCHAR(100) NULL,
    `state` VARCHAR(100) NULL,
    `postcode` VARCHAR(20) NULL,
    `country` VARCHAR(100) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `unit_addresses_unit_id_idx`(`unit_id`),
    PRIMARY KEY (`unit_address_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `unit_responsibilities` (
    `unit_responsibility_id` INTEGER NOT NULL AUTO_INCREMENT,
    `unit_id` INTEGER NOT NULL,
    `responsibility_type` VARCHAR(80) NOT NULL,
    `user_id` INTEGER NULL,
    `employee_name` VARCHAR(150) NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `unit_responsibilities_unit_id_idx`(`unit_id`),
    PRIMARY KEY (`unit_responsibility_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `unit_attributes` (
    `unit_attribute_id` INTEGER NOT NULL AUTO_INCREMENT,
    `unit_id` INTEGER NOT NULL,
    `attribute_name` VARCHAR(100) NOT NULL,
    `data_type` VARCHAR(20) NOT NULL DEFAULT 'Text',
    `value` TEXT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `unit_attributes_unit_id_idx`(`unit_id`),
    PRIMARY KEY (`unit_attribute_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `unit_addresses` ADD CONSTRAINT `unit_addresses_unit_id_fkey` FOREIGN KEY (`unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `unit_responsibilities` ADD CONSTRAINT `unit_responsibilities_unit_id_fkey` FOREIGN KEY (`unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `unit_responsibilities` ADD CONSTRAINT `unit_responsibilities_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `unit_attributes` ADD CONSTRAINT `unit_attributes_unit_id_fkey` FOREIGN KEY (`unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE CASCADE ON UPDATE CASCADE;
