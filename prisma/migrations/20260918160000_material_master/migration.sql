-- Material Master.
--
-- Material classification moves from a free-text `material_type` column to three
-- lookup tables (category, group, type). The existing distinct type strings are
-- seeded as rows and each material is repointed at its row, so nothing is lost.

-- ── 1. Classification tables ─────────────────────────────────────────────────
CREATE TABLE `material_categories` (
    `category_id` INTEGER NOT NULL AUTO_INCREMENT,
    `category_code` VARCHAR(30) NOT NULL,
    `category_name` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `material_categories_category_code_key`(`category_code`),
    PRIMARY KEY (`category_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `material_groups` (
    `group_id` INTEGER NOT NULL AUTO_INCREMENT,
    `group_code` VARCHAR(30) NOT NULL,
    `group_name` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `material_groups_group_code_key`(`group_code`),
    PRIMARY KEY (`group_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `material_types` (
    `type_id` INTEGER NOT NULL AUTO_INCREMENT,
    `type_code` VARCHAR(30) NOT NULL,
    `type_name` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `material_types_type_code_key`(`type_code`),
    PRIMARY KEY (`type_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ── 2. New columns on materials ──────────────────────────────────────────────
ALTER TABLE `materials`
    ADD COLUMN `category_id` INTEGER NULL,
    ADD COLUMN `group_id` INTEGER NULL,
    ADD COLUMN `type_id` INTEGER NULL,
    ADD COLUMN `revision` VARCHAR(20) NULL,
    ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'Active';

-- ── 3. Seed types from the values already in use ─────────────────────────────
-- The code is derived from the name (upper-cased, spaces to underscores) so the
-- seeded rows look deliberate rather than auto-generated noise.
INSERT INTO `material_types` (`type_code`, `type_name`)
SELECT DISTINCT UPPER(REPLACE(TRIM(m.`material_type`), ' ', '_')), TRIM(m.`material_type`)
FROM `materials` m
WHERE m.`material_type` IS NOT NULL AND TRIM(m.`material_type`) <> '';

UPDATE `materials` m
JOIN `material_types` t ON t.`type_name` = TRIM(m.`material_type`)
SET m.`type_id` = t.`type_id`
WHERE m.`material_type` IS NOT NULL AND TRIM(m.`material_type`) <> '';

-- A starter category and group so the pickers are not empty on first use.
INSERT INTO `material_categories` (`category_code`, `category_name`) VALUES
    ('DIRECT', 'Direct Material'),
    ('INDIRECT', 'Indirect Material');

INSERT INTO `material_groups` (`group_code`, `group_name`) VALUES
    ('GEN', 'General');

-- ── 4. Retire the free-text column ───────────────────────────────────────────
ALTER TABLE `materials` DROP COLUMN `material_type`;

-- ── 5. Constraints ───────────────────────────────────────────────────────────
ALTER TABLE `materials`
    ADD CONSTRAINT `materials_category_id_fkey`
    FOREIGN KEY (`category_id`) REFERENCES `material_categories`(`category_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `materials`
    ADD CONSTRAINT `materials_group_id_fkey`
    FOREIGN KEY (`group_id`) REFERENCES `material_groups`(`group_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `materials`
    ADD CONSTRAINT `materials_type_id_fkey`
    FOREIGN KEY (`type_id`) REFERENCES `material_types`(`type_id`) ON DELETE SET NULL ON UPDATE CASCADE;
