-- A1 Organization Structure overhaul.
--
-- Replaces the fixed Company > Plant > Area > Line > Work Center chain with a
-- generic typed tree: `unit_types` (the base) + self-referencing
-- `organization_units`. Existing rows are carried across, not dropped — each old
-- table becomes a unit type and each row becomes a unit, with parents rewired.

-- ── 1. New tables ────────────────────────────────────────────────────────────
CREATE TABLE `unit_types` (
    `unit_type_id` INTEGER NOT NULL AUTO_INCREMENT,
    `type_code` VARCHAR(30) NOT NULL,
    `type_name` VARCHAR(100) NOT NULL,
    `category` VARCHAR(60) NULL,
    `operational_unit` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `unit_types_type_code_key`(`type_code`),
    PRIMARY KEY (`unit_type_id`)
) DEFAULT CHARACTER SET utf8mb4;

CREATE TABLE `organization_units` (
    `unit_id` INTEGER NOT NULL AUTO_INCREMENT,
    `unit_code` VARCHAR(30) NOT NULL,
    `unit_name` VARCHAR(150) NOT NULL,
    `type_id` INTEGER NOT NULL,
    `parent_id` INTEGER NULL,
    `pic_id` INTEGER NULL,
    `state` VARCHAR(60) NULL,
    `effective_from` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `organization_units_unit_code_key`(`unit_code`),
    INDEX `organization_units_parent_id_idx`(`parent_id`),
    INDEX `organization_units_type_id_idx`(`type_id`),
    PRIMARY KEY (`unit_id`)
) DEFAULT CHARACTER SET utf8mb4;

-- ── 2. Seed the five types the old schema hardcoded ──────────────────────────
-- Only work centers were operational (they were the ones holding machines).
INSERT INTO `unit_types` (`type_code`, `type_name`, `category`, `operational_unit`) VALUES
    ('COMPANY', 'Company',     'Legal',      false),
    ('PLANT',   'Plant',       'Site',       false),
    ('AREA',    'Area',        'Production', false),
    ('LINE',    'Line',        'Production', false),
    ('WC',      'Work Center', 'Process',    true);

-- ── 3. Carry the rows across, level by level ─────────────────────────────────
-- `old_key` is a temporary column holding "<table>:<old id>" so the next level
-- can find its parent's new id. It is dropped at the end of this step.
ALTER TABLE `organization_units` ADD COLUMN `old_key` VARCHAR(40) NULL;

INSERT INTO `organization_units`
    (`unit_code`, `unit_name`, `type_id`, `parent_id`, `pic_id`, `state`, `status`, `created_at`, `old_key`)
SELECT c.`company_code`, c.`company_name`,
       (SELECT `unit_type_id` FROM `unit_types` WHERE `type_code` = 'COMPANY'),
       NULL, NULL, NULL, c.`status`, c.`created_at`, CONCAT('company:', c.`company_id`)
FROM `companies` c;

INSERT INTO `organization_units`
    (`unit_code`, `unit_name`, `type_id`, `parent_id`, `pic_id`, `state`, `status`, `created_at`, `old_key`)
SELECT p.`plant_code`, p.`plant_name`,
       (SELECT `unit_type_id` FROM `unit_types` WHERE `type_code` = 'PLANT'),
       (SELECT u.`unit_id` FROM `organization_units` u WHERE u.`old_key` = CONCAT('company:', p.`company_id`)),
       p.`manager_id`, p.`timezone`, p.`status`, p.`created_at`, CONCAT('plant:', p.`plant_id`)
FROM `plants` p;

INSERT INTO `organization_units`
    (`unit_code`, `unit_name`, `type_id`, `parent_id`, `pic_id`, `state`, `status`, `created_at`, `old_key`)
SELECT a.`area_code`, a.`area_name`,
       (SELECT `unit_type_id` FROM `unit_types` WHERE `type_code` = 'AREA'),
       (SELECT u.`unit_id` FROM `organization_units` u WHERE u.`old_key` = CONCAT('plant:', a.`plant_id`)),
       a.`responsible_id`, NULL, a.`status`, a.`created_at`, CONCAT('area:', a.`area_id`)
FROM `production_areas` a;

INSERT INTO `organization_units`
    (`unit_code`, `unit_name`, `type_id`, `parent_id`, `pic_id`, `state`, `status`, `created_at`, `old_key`)
SELECT l.`line_code`, l.`line_name`,
       (SELECT `unit_type_id` FROM `unit_types` WHERE `type_code` = 'LINE'),
       (SELECT u.`unit_id` FROM `organization_units` u WHERE u.`old_key` = CONCAT('area:', l.`area_id`)),
       NULL, NULL, l.`status`, l.`created_at`, CONCAT('line:', l.`line_id`)
FROM `production_lines` l;

INSERT INTO `organization_units`
    (`unit_code`, `unit_name`, `type_id`, `parent_id`, `pic_id`, `state`, `status`, `created_at`, `old_key`)
SELECT w.`work_center_code`, w.`name`,
       (SELECT `unit_type_id` FROM `unit_types` WHERE `type_code` = 'WC'),
       (SELECT u.`unit_id` FROM `organization_units` u WHERE u.`old_key` = CONCAT('line:', w.`line_id`)),
       NULL, NULL, w.`status`, w.`created_at`, CONCAT('wc:', w.`work_center_id`)
FROM `work_centers` w;

-- ── 4. Repoint machines at their work center's new unit ──────────────────────
ALTER TABLE `machines` ADD COLUMN `organization_unit_id` INTEGER NULL;

UPDATE `machines` m
JOIN `organization_units` u ON u.`old_key` = CONCAT('wc:', m.`work_center_id`)
SET m.`organization_unit_id` = u.`unit_id`
WHERE m.`work_center_id` IS NOT NULL;

ALTER TABLE `machines` DROP FOREIGN KEY `machines_work_center_id_fkey`;
ALTER TABLE `machines` DROP COLUMN `work_center_id`;

-- ── 5. Drop the old chain, children first ────────────────────────────────────
DROP TABLE `work_centers`;
DROP TABLE `production_lines`;
DROP TABLE `production_areas`;
DROP TABLE `plants`;
DROP TABLE `companies`;

-- ── 6. Constraints, and retire the scratch column ────────────────────────────
ALTER TABLE `organization_units` DROP COLUMN `old_key`;

ALTER TABLE `organization_units`
    ADD CONSTRAINT `organization_units_type_id_fkey`
    FOREIGN KEY (`type_id`) REFERENCES `unit_types`(`unit_type_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `organization_units`
    ADD CONSTRAINT `organization_units_parent_id_fkey`
    FOREIGN KEY (`parent_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `organization_units`
    ADD CONSTRAINT `organization_units_pic_id_fkey`
    FOREIGN KEY (`pic_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `machines`
    ADD CONSTRAINT `machines_organization_unit_id_fkey`
    FOREIGN KEY (`organization_unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;
