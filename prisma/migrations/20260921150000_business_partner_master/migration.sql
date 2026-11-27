-- Business Partner Master.
--
-- Merges suppliers and customers into one `business_partners` table with a
-- `partner_class` of Supplier / Customer / Both. Existing rows are carried
-- across and the two foreign keys remapped; nothing is dropped until the data
-- has moved.
--
-- Collation is pinned to utf8mb4_unicode_ci to match the tables these join
-- against — the server default differs and would break text comparisons.

-- ── 1. New tables ────────────────────────────────────────────────────────────
CREATE TABLE `partner_categories` (
    `category_id` INTEGER NOT NULL AUTO_INCREMENT,
    `category_code` VARCHAR(30) NOT NULL,
    `category_name` VARCHAR(100) NOT NULL,
    `partner_class` ENUM('Supplier','Customer','Both') NOT NULL DEFAULT 'Both',
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE INDEX `partner_categories_category_code_key`(`category_code`),
    PRIMARY KEY (`category_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `business_partners` (
    `partner_id` INTEGER NOT NULL AUTO_INCREMENT,
    `partner_code` VARCHAR(50) NOT NULL,
    `partner_name` VARCHAR(150) NOT NULL,
    `partner_class` ENUM('Supplier','Customer','Both') NOT NULL DEFAULT 'Supplier',
    `category_id` INTEGER NULL,
    `registration_no` VARCHAR(60) NULL,
    `primary_contact` VARCHAR(100) NULL,
    `phone` VARCHAR(30) NULL,
    `email` VARCHAR(100) NULL,
    `address` VARCHAR(255) NULL,
    `country` VARCHAR(60) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lead_time_days` INTEGER NULL,
    `preferred` BOOLEAN NOT NULL DEFAULT false,
    `quality_rating` DECIMAL(3,1) NULL,
    `delivery_requirement` TEXT NULL,
    `old_key` VARCHAR(40) NULL,
    UNIQUE INDEX `business_partners_partner_code_key`(`partner_code`),
    INDEX `business_partners_partner_class_idx`(`partner_class`),
    PRIMARY KEY (`partner_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `partner_products` (
    `partner_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    PRIMARY KEY (`partner_id`, `product_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ── 2. Seed categories ───────────────────────────────────────────────────────
INSERT INTO `partner_categories` (`category_code`, `category_name`, `partner_class`) VALUES
    ('RAW', 'Raw Material Supplier', 'Supplier'),
    ('SERV', 'Service Provider',      'Supplier'),
    ('OEM', 'OEM Customer',           'Customer'),
    ('DIST', 'Distributor',           'Customer'),
    ('GEN', 'General',                'Both');

-- ── 3. Carry suppliers across ────────────────────────────────────────────────
-- `supplier_code` is nullable on the old table but the merged code is not, so a
-- missing one falls back to a generated SUP-<id>.
INSERT INTO `business_partners`
    (`partner_code`, `partner_name`, `partner_class`, `category_id`, `primary_contact`,
     `phone`, `email`, `address`, `status`, `created_at`, `old_key`)
SELECT COALESCE(NULLIF(TRIM(s.`supplier_code`), ''), CONCAT('SUP-', s.`supplier_id`)),
       s.`supplier_name`, 'Supplier',
       (SELECT `category_id` FROM `partner_categories` WHERE `category_code` = 'RAW'),
       s.`contact_person`, s.`phone`, s.`email`, s.`address`,
       CASE WHEN s.`is_active` THEN 'Active' ELSE 'Inactive' END,
       s.`created_at`, CONCAT('supplier:', s.`supplier_id`)
FROM `suppliers` s;

-- ── 4. Carry customers across ────────────────────────────────────────────────
INSERT INTO `business_partners`
    (`partner_code`, `partner_name`, `partner_class`, `category_id`, `primary_contact`,
     `phone`, `email`, `address`, `status`, `created_at`, `old_key`)
SELECT COALESCE(NULLIF(TRIM(c.`customer_code`), ''), CONCAT('CUST-', c.`customer_id`)),
       c.`customer_name`, 'Customer',
       (SELECT `category_id` FROM `partner_categories` WHERE `category_code` = 'OEM'),
       c.`contact_person`, c.`phone`, c.`email`, c.`address`,
       CASE WHEN c.`is_active` THEN 'Active' ELSE 'Inactive' END,
       c.`created_at`, CONCAT('customer:', c.`customer_id`)
FROM `customers` c;

-- ── 5. Remap the two foreign keys ────────────────────────────────────────────
ALTER TABLE `materials` DROP FOREIGN KEY `materials_supplier_id_fkey`;
ALTER TABLE `prod_work_orders` DROP FOREIGN KEY `prod_work_orders_customer_id_fkey`;

UPDATE `materials` m
JOIN `business_partners` p ON p.`old_key` = CONCAT('supplier:', m.`supplier_id`)
SET m.`supplier_id` = p.`partner_id`
WHERE m.`supplier_id` IS NOT NULL;

UPDATE `prod_work_orders` w
JOIN `business_partners` p ON p.`old_key` = CONCAT('customer:', w.`customer_id`)
SET w.`customer_id` = p.`partner_id`
WHERE w.`customer_id` IS NOT NULL;

-- ── 6. Retire the old tables ─────────────────────────────────────────────────
DROP TABLE `suppliers`;
DROP TABLE `customers`;

ALTER TABLE `business_partners` DROP COLUMN `old_key`;

-- ── 7. Constraints ───────────────────────────────────────────────────────────
ALTER TABLE `business_partners`
    ADD CONSTRAINT `business_partners_category_id_fkey`
    FOREIGN KEY (`category_id`) REFERENCES `partner_categories`(`category_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `materials`
    ADD CONSTRAINT `materials_supplier_id_fkey`
    FOREIGN KEY (`supplier_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `prod_work_orders`
    ADD CONSTRAINT `prod_work_orders_customer_id_fkey`
    FOREIGN KEY (`customer_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `partner_products`
    ADD CONSTRAINT `partner_products_partner_id_fkey`
    FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `partner_products`
    ADD CONSTRAINT `partner_products_product_id_fkey`
    FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;
