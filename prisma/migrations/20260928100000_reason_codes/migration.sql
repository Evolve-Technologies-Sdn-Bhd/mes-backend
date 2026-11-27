-- Reason Code module: reason codes plus the three classification tables they
-- hang off (category, group, severity).
--
-- Purely additive: four new tables and their foreign keys. Nothing existing is
-- read or altered, so there is no data to preserve.

-- CreateTable
CREATE TABLE `reason_categories` (
    `reason_category_id` INTEGER NOT NULL AUTO_INCREMENT,
    `category_code` VARCHAR(30) NOT NULL,
    `category_name` VARCHAR(100) NOT NULL,
    `description` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reason_categories_category_code_key`(`category_code`),
    PRIMARY KEY (`reason_category_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reason_groups` (
    `reason_group_id` INTEGER NOT NULL AUTO_INCREMENT,
    `group_code` VARCHAR(30) NOT NULL,
    `group_name` VARCHAR(100) NOT NULL,
    `reason_category_id` INTEGER NOT NULL,
    `description` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reason_groups_group_code_key`(`group_code`),
    INDEX `reason_groups_reason_category_id_idx`(`reason_category_id`),
    PRIMARY KEY (`reason_group_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reason_severities` (
    `reason_severity_id` INTEGER NOT NULL AUTO_INCREMENT,
    `severity_code` VARCHAR(30) NOT NULL,
    `severity_name` VARCHAR(100) NOT NULL,
    `severity_rank` INTEGER NOT NULL,
    `description` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reason_severities_severity_code_key`(`severity_code`),
    UNIQUE INDEX `reason_severities_severity_rank_key`(`severity_rank`),
    PRIMARY KEY (`reason_severity_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reason_codes` (
    `reason_code_id` INTEGER NOT NULL AUTO_INCREMENT,
    `reason_code` VARCHAR(30) NOT NULL,
    `reason_name` VARCHAR(150) NOT NULL,
    `reason_category_id` INTEGER NULL,
    `reason_group_id` INTEGER NULL,
    `reason_severity_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reason_codes_reason_code_key`(`reason_code`),
    INDEX `reason_codes_reason_category_id_idx`(`reason_category_id`),
    INDEX `reason_codes_reason_group_id_idx`(`reason_group_id`),
    INDEX `reason_codes_reason_severity_id_idx`(`reason_severity_id`),
    PRIMARY KEY (`reason_code_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `reason_groups` ADD CONSTRAINT `reason_groups_reason_category_id_fkey` FOREIGN KEY (`reason_category_id`) REFERENCES `reason_categories`(`reason_category_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reason_codes` ADD CONSTRAINT `reason_codes_reason_category_id_fkey` FOREIGN KEY (`reason_category_id`) REFERENCES `reason_categories`(`reason_category_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reason_codes` ADD CONSTRAINT `reason_codes_reason_group_id_fkey` FOREIGN KEY (`reason_group_id`) REFERENCES `reason_groups`(`reason_group_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reason_codes` ADD CONSTRAINT `reason_codes_reason_severity_id_fkey` FOREIGN KEY (`reason_severity_id`) REFERENCES `reason_severities`(`reason_severity_id`) ON DELETE SET NULL ON UPDATE CASCADE;

