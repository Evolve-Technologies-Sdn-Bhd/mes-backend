-- UoM overhaul: four tables behind the four tabs.
--
-- The existing 24 units and 32 conversions are preserved throughout. The free
-- text `category` column becomes a real `uom_categories` row, and `is_active`
-- becomes the `status` string every other module uses.
--
-- Written by hand rather than generated: the generated version dropped the
-- columns before their data had anywhere to go, and dropped the from_uom_id
-- foreign key without putting it back.

-- ── 1. Categories ───────────────────────────────────────────────────────────
-- Pinned to utf8mb4_unicode_ci to match the tables it will be joined against;
-- the server default (utf8mb4_0900_ai_ci) makes text joins fail at runtime.
CREATE TABLE `uom_categories` (
    `uom_category_id` INTEGER NOT NULL AUTO_INCREMENT,
    `category_code` VARCHAR(30) NOT NULL,
    `category_name` VARCHAR(100) NOT NULL,
    `dimension_type` ENUM('Mass', 'Length', 'Area', 'Volume', 'Count', 'Time', 'Temperature', 'Pressure', 'Speed', 'Energy', 'Power', 'Percentage') NOT NULL,
    `description` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uom_categories_category_code_key`(`category_code`),
    PRIMARY KEY (`uom_category_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- One category per distinct value already in use. The dimension is derived from
-- the name; "Quantity" is the house term for what the dimension list calls
-- Count, so the name is kept and only the dimension is normalised. Anything
-- unrecognised falls back to Count rather than failing the migration.
INSERT INTO `uom_categories` (`category_code`, `category_name`, `dimension_type`, `description`)
SELECT
    UPPER(REPLACE(`category`, ' ', '_')),
    `category`,
    CASE `category`
        WHEN 'Mass'        THEN 'Mass'
        WHEN 'Weight'      THEN 'Mass'
        WHEN 'Length'      THEN 'Length'
        WHEN 'Distance'    THEN 'Length'
        WHEN 'Area'        THEN 'Area'
        WHEN 'Volume'      THEN 'Volume'
        WHEN 'Quantity'    THEN 'Count'
        WHEN 'Count'       THEN 'Count'
        WHEN 'Time'        THEN 'Time'
        WHEN 'Temperature' THEN 'Temperature'
        WHEN 'Pressure'    THEN 'Pressure'
        WHEN 'Speed'       THEN 'Speed'
        WHEN 'Energy'      THEN 'Energy'
        WHEN 'Power'       THEN 'Power'
        WHEN 'Percentage'  THEN 'Percentage'
        ELSE 'Count'
    END,
    CONCAT('Migrated from the free-text unit category "', `category`, '".')
FROM (SELECT DISTINCT `category` FROM `units_of_measure`) AS existing;

-- ── 2. Units: new columns ───────────────────────────────────────────────────
-- `uom_code` arrives nullable so the 24 existing rows can be filled before the
-- NOT NULL and UNIQUE are applied.
ALTER TABLE `units_of_measure`
    ADD COLUMN `uom_code` VARCHAR(30) NULL,
    ADD COLUMN `uom_category_id` INTEGER NULL,
    ADD COLUMN `is_base_uom` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `description` TEXT NULL,
    ADD COLUMN `decimal_places` INTEGER NOT NULL DEFAULT 2,
    ADD COLUMN `min_increment` DECIMAL(18, 8) NULL,
    ADD COLUMN `rounding_rule` VARCHAR(30) NOT NULL DEFAULT 'Half Up',
    ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'Active';

-- Symbols are already unique, so an uppercased symbol is a unique code.
UPDATE `units_of_measure` SET `uom_code` = UPPER(`symbol`) WHERE `uom_code` IS NULL;

-- Point each unit at the category row created from its old text value.
UPDATE `units_of_measure` u
JOIN `uom_categories` c ON c.`category_name` = u.`category`
SET u.`uom_category_id` = c.`uom_category_id`;

-- Carry the old boolean across before the column goes.
UPDATE `units_of_measure` SET `status` = IF(`is_active`, 'Active', 'Inactive');

-- Count-like units are whole things: a box is not 2.00 boxes.
UPDATE `units_of_measure` u
JOIN `uom_categories` c ON c.`uom_category_id` = u.`uom_category_id`
SET u.`decimal_places` = 0
WHERE c.`dimension_type` = 'Count';

-- The SI base of each family, so conversions have something to hang off.
-- Any category without one of these simply has no base until someone sets it.
UPDATE `units_of_measure` SET `is_base_uom` = true
WHERE `symbol` IN ('kg', 'm', 'L', 'pcs', 's');

-- ── 3. Units: lock the new column down, drop the old ones ───────────────────
ALTER TABLE `units_of_measure` MODIFY COLUMN `uom_code` VARCHAR(30) NOT NULL;
CREATE UNIQUE INDEX `units_of_measure_uom_code_key` ON `units_of_measure`(`uom_code`);
CREATE INDEX `units_of_measure_uom_category_id_idx` ON `units_of_measure`(`uom_category_id`);

ALTER TABLE `units_of_measure`
    ADD CONSTRAINT `units_of_measure_uom_category_id_fkey`
    FOREIGN KEY (`uom_category_id`) REFERENCES `uom_categories`(`uom_category_id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `units_of_measure` DROP COLUMN `category`, DROP COLUMN `is_active`;

-- ── 4. Conversions ──────────────────────────────────────────────────────────
ALTER TABLE `uom_conversions`
    ADD COLUMN `conversion_scope` ENUM('Global', 'Material', 'Product', 'Packaging') NOT NULL DEFAULT 'Global',
    ADD COLUMN `conversion_offset` DECIMAL(18, 8) NOT NULL DEFAULT 0,
    ADD COLUMN `conversion_formula` TEXT NULL,
    ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- Scope joins the key so a material-specific rate can sit beside the global
-- one. The new index is created BEFORE the old one is dropped: it also leads
-- with from_uom_id, so it takes over backing that foreign key and the FK never
-- has to be dropped and rebuilt.
CREATE UNIQUE INDEX `uom_conversions_from_uom_id_to_uom_id_conversion_scope_key`
    ON `uom_conversions`(`from_uom_id`, `to_uom_id`, `conversion_scope`);
DROP INDEX `uom_conversions_from_uom_id_to_uom_id_key` ON `uom_conversions`;

-- ── 5. Assignments ──────────────────────────────────────────────────────────
CREATE TABLE `uom_assignments` (
    `assignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `entity_type` VARCHAR(40) NOT NULL,
    `entity_id` INTEGER NULL,
    `entity_name` VARCHAR(150) NOT NULL,
    `uom_id` INTEGER NOT NULL,
    `usage_type` VARCHAR(40) NOT NULL,
    `is_default_uom` BOOLEAN NOT NULL DEFAULT false,
    `conversion_formula` TEXT NULL,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `uom_assignments_entity_type_entity_id_idx`(`entity_type`, `entity_id`),
    INDEX `uom_assignments_uom_id_idx`(`uom_id`),
    PRIMARY KEY (`assignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `uom_assignments`
    ADD CONSTRAINT `uom_assignments_uom_id_fkey`
    FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
