-- Partner roles as a mapping table.
--
-- `business_partners.partner_class` allowed exactly one class per partner, and
-- "Both" was a patch covering only the supplier+customer case. A supplier who is
-- also a subcontractor had nowhere to live. Roles become rows, so a partner can
-- hold any combination, each with its own internal code and category.
--
-- Existing classes are backfilled as role rows before the column is dropped —
-- a "Both" partner becomes two rows, which is exactly the point.

-- ── 1. New columns on the partner ────────────────────────────────────────────
ALTER TABLE `business_partners`
    ADD COLUMN `tax_number` VARCHAR(60) NULL,
    ADD COLUMN `website_url` VARCHAR(255) NULL,
    ADD COLUMN `remarks` TEXT NULL,
    ADD COLUMN `process_capability` TEXT NULL;

-- ── 2. The mapping table ─────────────────────────────────────────────────────
CREATE TABLE `partner_roles` (
    `partner_role_id` INTEGER NOT NULL AUTO_INCREMENT,
    `partner_id` INTEGER NOT NULL,
    `role` ENUM('Supplier','Customer','Subcontractor','Service Provider','Manufacturer') NOT NULL,
    `internal_code` VARCHAR(50) NULL,
    `category_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `partner_roles_partner_id_role_key`(`partner_id`, `role`),
    INDEX `partner_roles_role_idx`(`role`),
    PRIMARY KEY (`partner_role_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ── 3. Backfill roles from the old class ─────────────────────────────────────
-- Supplier and Both -> a Supplier role. The partner's existing category and code
-- carry onto the role as its starting values.
INSERT INTO `partner_roles` (`partner_id`, `role`, `internal_code`, `category_id`, `status`)
SELECT p.`partner_id`, 'Supplier', p.`partner_code`, p.`category_id`, p.`status`
FROM `business_partners` p
WHERE p.`partner_class` IN ('Supplier', 'Both');

-- Customer and Both -> a Customer role.
INSERT INTO `partner_roles` (`partner_id`, `role`, `internal_code`, `category_id`, `status`)
SELECT p.`partner_id`, 'Customer', p.`partner_code`, p.`category_id`, p.`status`
FROM `business_partners` p
WHERE p.`partner_class` IN ('Customer', 'Both');

-- ── 4. Retire the single-class column ────────────────────────────────────────
ALTER TABLE `business_partners` DROP COLUMN `partner_class`;

-- ── 5. Categories: scope to a role instead of a class ────────────────────────
-- 'Both' meant "applies to either", which is now expressed as NULL = any role.
ALTER TABLE `partner_categories`
    ADD COLUMN `applies_to` ENUM('Supplier','Customer','Subcontractor','Service Provider','Manufacturer') NULL;

UPDATE `partner_categories` SET `applies_to` = 'Supplier' WHERE `partner_class` = 'Supplier';
UPDATE `partner_categories` SET `applies_to` = 'Customer' WHERE `partner_class` = 'Customer';
UPDATE `partner_categories` SET `applies_to` = NULL       WHERE `partner_class` = 'Both';

ALTER TABLE `partner_categories` DROP COLUMN `partner_class`;

-- ── 6. Constraints ───────────────────────────────────────────────────────────
ALTER TABLE `partner_roles`
    ADD CONSTRAINT `partner_roles_partner_id_fkey`
    FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `partner_roles`
    ADD CONSTRAINT `partner_roles_category_id_fkey`
    FOREIGN KEY (`category_id`) REFERENCES `partner_categories`(`category_id`) ON DELETE SET NULL ON UPDATE CASCADE;
