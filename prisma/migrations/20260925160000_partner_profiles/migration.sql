-- Business partner profiles: customer-side fields, the twelve quality switches,
-- and the three repeatable detail tables (contacts, addresses, deliveries).
--
-- Also drops `quality_rating`, which is not used anywhere in the module. One
-- partner held a value (Polymer Solutions, 4.2); it is in the pre-migration
-- backup if it turns out to be wanted.
--
-- The existing single contact and address fields on business_partners are NOT
-- dropped — the partner lists read them. Instead their contents are copied into
-- the new tables as each partner's first (primary) row, so nothing is stranded
-- and the new tables open with real data rather than empty.

-- ── 1. Customer-side + quality columns ──────────────────────────────────────
ALTER TABLE `business_partners`
    ADD COLUMN `customer_type` VARCHAR(60) NULL,
    ADD COLUMN `priority_level` VARCHAR(30) NULL,
    ADD COLUMN `preferred_customer` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `customer_remarks` TEXT NULL,
    ADD COLUMN `incoming_inspection_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `coa_required_from_supplier` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `coc_required_from_supplier` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `supplier_audit_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `final_inspection_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `coa_required_by_customer` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `coc_required_by_customer` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `customer_specific_inspection` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `inspection_report_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `sample_approval_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `ppap_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `traceability_required` BOOLEAN NOT NULL DEFAULT false;

-- ── 2. Detail tables ────────────────────────────────────────────────────────
-- Pinned to utf8mb4_unicode_ci to match the tables they join against; the
-- server default (utf8mb4_0900_ai_ci) makes text joins fail at runtime.
CREATE TABLE `partner_contacts` (
    `contact_id` INTEGER NOT NULL AUTO_INCREMENT,
    `partner_id` INTEGER NOT NULL,
    `contact_name` VARCHAR(120) NOT NULL,
    `department` VARCHAR(80) NULL,
    `position` VARCHAR(80) NULL,
    `email` VARCHAR(120) NULL,
    `office_phone` VARCHAR(30) NULL,
    `mobile_phone` VARCHAR(30) NULL,
    `notification_recipient` BOOLEAN NOT NULL DEFAULT false,
    `remarks` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `partner_contacts_partner_id_idx`(`partner_id`),
    PRIMARY KEY (`contact_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `partner_addresses` (
    `address_id` INTEGER NOT NULL AUTO_INCREMENT,
    `partner_id` INTEGER NOT NULL,
    `address_type` VARCHAR(40) NOT NULL,
    `line1` VARCHAR(160) NULL,
    `line2` VARCHAR(160) NULL,
    `city` VARCHAR(80) NULL,
    `state` VARCHAR(80) NULL,
    `postcode` VARCHAR(20) NULL,
    `country` VARCHAR(80) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `partner_addresses_partner_id_idx`(`partner_id`),
    PRIMARY KEY (`address_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `partner_deliveries` (
    `delivery_id` INTEGER NOT NULL AUTO_INCREMENT,
    `partner_id` INTEGER NOT NULL,
    `logistic_type` VARCHAR(60) NULL,
    `location` VARCHAR(255) NULL,
    `operating_window` VARCHAR(120) NULL,
    `lead_time_days` INTEGER NULL,
    `incoterm` VARCHAR(30) NULL,
    `delivery_method` VARCHAR(60) NULL,
    `transport_mode` VARCHAR(60) NULL,
    `preferred_carrier` VARCHAR(120) NULL,
    `delivery_frequency` VARCHAR(60) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `partner_deliveries_partner_id_idx`(`partner_id`),
    PRIMARY KEY (`delivery_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `partner_contacts` ADD CONSTRAINT `partner_contacts_partner_id_fkey`
    FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `partner_addresses` ADD CONSTRAINT `partner_addresses_partner_id_fkey`
    FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`)
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `partner_deliveries` ADD CONSTRAINT `partner_deliveries_partner_id_fkey`
    FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

-- ── 3. Carry the existing single contact / address across ────────────────────
-- One row each, sort_order 0, so it lands as the primary the lists already show.
INSERT INTO `partner_contacts`
    (`partner_id`, `contact_name`, `email`, `office_phone`, `notification_recipient`, `status`, `sort_order`)
SELECT `partner_id`, `primary_contact`, `email`, `phone`, true, 'Active', 0
FROM `business_partners`
WHERE `primary_contact` IS NOT NULL AND TRIM(`primary_contact`) <> '';

INSERT INTO `partner_addresses`
    (`partner_id`, `address_type`, `line1`, `country`, `sort_order`)
SELECT `partner_id`, 'Registered', `address`, `country`, 0
FROM `business_partners`
WHERE `address` IS NOT NULL AND TRIM(`address`) <> '';

-- ── 4. Drop the unused quality rating ───────────────────────────────────────
ALTER TABLE `business_partners` DROP COLUMN `quality_rating`;
