-- Material Master: the six-step wizard's data.
--
-- Written by hand rather than generated, for three reasons the generated
-- version gets wrong:
--   * it drops `specs` before its contents have anywhere to go;
--   * it drops the from_uom_id foreign key to swap an index, instead of
--     creating the replacement first and letting it take over;
--   * the single `supplier_id` needs copying into the new supplier list before
--     that list becomes the source of truth.
--
-- The guiding rule: Business Partner and Unit of Measure own their data. A
-- material references them — it does not keep its own copies. So there is no
-- material-owned unit table (UomAssignment already does that), no second
-- description (remarks), and no per-supplier minimum stock (reorderLevel).

-- ── 1. New tables ───────────────────────────────────────────────────────────
-- CreateTable
CREATE TABLE `material_specifications` (
    `specification_id` INTEGER NOT NULL AUTO_INCREMENT,
    `material_id` INTEGER NOT NULL,
    `specification` VARCHAR(120) NOT NULL,
    `value` VARCHAR(160) NULL,
    `minimum_limit` DECIMAL(18, 6) NULL,
    `target` DECIMAL(18, 6) NULL,
    `maximum_limit` DECIMAL(18, 6) NULL,
    `uom_id` INTEGER NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `material_specifications_material_id_idx`(`material_id`),
    PRIMARY KEY (`specification_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_suppliers` (
    `material_supplier_id` INTEGER NOT NULL AUTO_INCREMENT,
    `material_id` INTEGER NOT NULL,
    `supplier_id` INTEGER NOT NULL,
    `supplier_material_code` VARCHAR(60) NULL,
    `lead_time_days` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `material_suppliers_material_id_idx`(`material_id`),
    UNIQUE INDEX `material_suppliers_material_id_supplier_id_key`(`material_id`, `supplier_id`),
    PRIMARY KEY (`material_supplier_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_packagings` (
    `packaging_id` INTEGER NOT NULL AUTO_INCREMENT,
    `material_id` INTEGER NOT NULL,
    `packaging_type` VARCHAR(80) NOT NULL,
    `quantity` DECIMAL(18, 4) NULL,
    `package_uom_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `material_packagings_material_id_idx`(`material_id`),
    PRIMARY KEY (`packaging_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_substitutes` (
    `substitute_id` INTEGER NOT NULL AUTO_INCREMENT,
    `material_id` INTEGER NOT NULL,
    `substitute_material_id` INTEGER NOT NULL,
    `priority` INTEGER NULL,
    `approval_required` BOOLEAN NOT NULL DEFAULT false,
    `effective_from` DATE NULL,
    `effective_to` DATE NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `material_substitutes_material_id_idx`(`material_id`),
    UNIQUE INDEX `material_substitutes_material_id_substitute_material_id_key`(`material_id`, `substitute_material_id`),
    PRIMARY KEY (`substitute_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ── 2. New columns ──────────────────────────────────────────────────────────
ALTER TABLE `materials`
    ADD COLUMN `approval_status` VARCHAR(30) NULL,
    ADD COLUMN `revision_description` TEXT NULL,
    ADD COLUMN `revision_effective_from` DATE NULL,
    ADD COLUMN `revision_effective_to` DATE NULL,
    ADD COLUMN `incoming_inspection_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `quarantine_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `coa_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `coc_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `lot_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `batch_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `serial_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `expiry_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `inventory_method` VARCHAR(30) NULL;

ALTER TABLE `uom_conversions`
    ADD COLUMN `material_id` INTEGER NULL,
    ADD COLUMN `rounding` VARCHAR(30) NULL;

-- ── 3. Foreign keys and indexes for the new tables ──────────────────────────
ALTER TABLE `material_specifications` ADD CONSTRAINT `material_specifications_material_id_fkey`
    FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `material_specifications` ADD CONSTRAINT `material_specifications_uom_id_fkey`
    FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `material_suppliers` ADD CONSTRAINT `material_suppliers_material_id_fkey`
    FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `material_suppliers` ADD CONSTRAINT `material_suppliers_supplier_id_fkey`
    FOREIGN KEY (`supplier_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `material_packagings` ADD CONSTRAINT `material_packagings_material_id_fkey`
    FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `material_packagings` ADD CONSTRAINT `material_packagings_package_uom_id_fkey`
    FOREIGN KEY (`package_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `material_substitutes` ADD CONSTRAINT `material_substitutes_material_id_fkey`
    FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `material_substitutes` ADD CONSTRAINT `material_substitutes_substitute_material_id_fkey`
    FOREIGN KEY (`substitute_material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── 4. Carry the existing data across ───────────────────────────────────────
-- The free-text specs JSON becomes one specification row per key. These are
-- values rather than ranges ("grade": "A36"), so they land in `value`.
INSERT INTO `material_specifications` (`material_id`, `specification`, `value`, `sort_order`)
SELECT m.`material_id`,
       jt.`k`,
       JSON_UNQUOTE(JSON_EXTRACT(m.`specs`, CONCAT('$."', jt.`k`, '"'))),
       jt.`idx` - 1
FROM `materials` m
JOIN JSON_TABLE(
       JSON_KEYS(m.`specs`),
       '$[*]' COLUMNS (`k` VARCHAR(120) PATH '$', `idx` FOR ORDINALITY)
     ) jt
WHERE m.`specs` IS NOT NULL AND JSON_LENGTH(m.`specs`) > 0;

-- The single primary supplier becomes the first row of the supplier list, so
-- nothing is lost and `materials.supplier_id` keeps agreeing with row 0.
INSERT INTO `material_suppliers` (`material_id`, `supplier_id`, `status`, `sort_order`)
SELECT `material_id`, `supplier_id`, 'Active', 0
FROM `materials`
WHERE `supplier_id` IS NOT NULL;

-- ── 5. Material-scoped conversions can now name their material ──────────────
-- The new index leads with from_uom_id too, so it takes over backing that
-- foreign key and the key itself is never dropped.
CREATE UNIQUE INDEX `uom_conversions_pair_scope_material_key`
    ON `uom_conversions`(`from_uom_id`, `to_uom_id`, `conversion_scope`, `material_id`);
DROP INDEX `uom_conversions_from_uom_id_to_uom_id_conversion_scope_key` ON `uom_conversions`;
CREATE INDEX `uom_conversions_material_id_idx` ON `uom_conversions`(`material_id`);
ALTER TABLE `uom_conversions` ADD CONSTRAINT `uom_conversions_material_id_fkey`
    FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ── 6. Drop the superseded column ───────────────────────────────────────────
ALTER TABLE `materials` DROP COLUMN `specs`;
