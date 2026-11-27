-- Product Master.
-- Purely additive: new classification/attribute/variant/spec/packaging tables,
-- new columns on `products` and on `partner_products`. The existing Product
-- rows that BOMs and work orders already point at are kept and filled in by
-- the master data screen, rather than being replaced by a second product table.

-- AlterTable
ALTER TABLE `partner_products` ADD COLUMN `customer_product_code` VARCHAR(60) NULL,
    ADD COLUMN `customer_product_name` VARCHAR(160) NULL,
    ADD COLUMN `customer_specification` TEXT NULL,
    ADD COLUMN `sort_order` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `products` ADD COLUMN `approval_status` VARCHAR(30) NULL,
    ADD COLUMN `base_uom` VARCHAR(20) NULL,
    ADD COLUMN `batch_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `category_id` INTEGER NULL,
    ADD COLUMN `certificate_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `default_org_unit_id` INTEGER NULL,
    ADD COLUMN `expiry_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `family_id` INTEGER NULL,
    ADD COLUMN `final_inspection_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `genealogy_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `group_id` INTEGER NULL,
    ADD COLUMN `in_process_inspection_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `lot_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `product_type` VARCHAR(40) NULL,
    ADD COLUMN `production_mode` VARCHAR(30) NULL,
    ADD COLUMN `production_strategy` VARCHAR(30) NULL,
    ADD COLUMN `quality_release_required` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `revision` VARCHAR(20) NULL,
    ADD COLUMN `revision_description` TEXT NULL,
    ADD COLUMN `revision_effective_from` DATE NULL,
    ADD COLUMN `revision_effective_to` DATE NULL,
    ADD COLUMN `serial_controlled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'Active';

-- CreateTable
CREATE TABLE `product_categories` (
    `product_category_id` INTEGER NOT NULL AUTO_INCREMENT,
    `category_code` VARCHAR(30) NOT NULL,
    `category_name` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_categories_category_code_key`(`category_code`),
    PRIMARY KEY (`product_category_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_groups` (
    `product_group_id` INTEGER NOT NULL AUTO_INCREMENT,
    `group_code` VARCHAR(30) NOT NULL,
    `group_name` VARCHAR(100) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_groups_group_code_key`(`group_code`),
    PRIMARY KEY (`product_group_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_families` (
    `product_family_id` INTEGER NOT NULL AUTO_INCREMENT,
    `family_code` VARCHAR(30) NOT NULL,
    `family_name` VARCHAR(100) NOT NULL,
    `description` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_families_family_code_key`(`family_code`),
    PRIMARY KEY (`product_family_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_attributes` (
    `attribute_id` INTEGER NOT NULL AUTO_INCREMENT,
    `attribute_code` VARCHAR(30) NOT NULL,
    `attribute_name` VARCHAR(100) NOT NULL,
    `data_type` VARCHAR(30) NULL,
    `uom_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_attributes_attribute_code_key`(`attribute_code`),
    PRIMARY KEY (`attribute_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_variants` (
    `variant_id` INTEGER NOT NULL AUTO_INCREMENT,
    `product_id` INTEGER NOT NULL,
    `variant_code` VARCHAR(50) NOT NULL,
    `variant_name` VARCHAR(160) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `product_variants_product_id_idx`(`product_id`),
    UNIQUE INDEX `product_variants_product_id_variant_code_key`(`product_id`, `variant_code`),
    PRIMARY KEY (`variant_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_variant_attributes` (
    `variant_attribute_id` INTEGER NOT NULL AUTO_INCREMENT,
    `variant_id` INTEGER NOT NULL,
    `attribute_id` INTEGER NOT NULL,
    `value` VARCHAR(160) NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `product_variant_attributes_variant_id_idx`(`variant_id`),
    UNIQUE INDEX `product_variant_attributes_variant_id_attribute_id_key`(`variant_id`, `attribute_id`),
    PRIMARY KEY (`variant_attribute_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_specifications` (
    `product_specification_id` INTEGER NOT NULL AUTO_INCREMENT,
    `product_id` INTEGER NOT NULL,
    `variant_id` INTEGER NULL,
    `specification` VARCHAR(120) NOT NULL,
    `value` VARCHAR(160) NULL,
    `minimum_limit` DECIMAL(18, 6) NULL,
    `target` DECIMAL(18, 6) NULL,
    `maximum_limit` DECIMAL(18, 6) NULL,
    `uom_id` INTEGER NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `product_specifications_product_id_idx`(`product_id`),
    PRIMARY KEY (`product_specification_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_packagings` (
    `product_packaging_id` INTEGER NOT NULL AUTO_INCREMENT,
    `product_id` INTEGER NOT NULL,
    `packaging_type` VARCHAR(80) NOT NULL,
    `quantity` DECIMAL(18, 4) NULL,
    `package_uom_id` INTEGER NULL,
    `net_weight` DECIMAL(18, 4) NULL,
    `gross_weight` DECIMAL(18, 4) NULL,
    `weight_uom_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `product_packagings_product_id_idx`(`product_id`),
    PRIMARY KEY (`product_packaging_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `products_category_id_idx` ON `products`(`category_id`);

-- CreateIndex
CREATE INDEX `products_group_id_idx` ON `products`(`group_id`);

-- CreateIndex
CREATE INDEX `products_family_id_idx` ON `products`(`family_id`);

-- AddForeignKey
ALTER TABLE `product_attributes` ADD CONSTRAINT `product_attributes_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `product_categories`(`product_category_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_group_id_fkey` FOREIGN KEY (`group_id`) REFERENCES `product_groups`(`product_group_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_family_id_fkey` FOREIGN KEY (`family_id`) REFERENCES `product_families`(`product_family_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_default_org_unit_id_fkey` FOREIGN KEY (`default_org_unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variant_attributes` ADD CONSTRAINT `product_variant_attributes_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`variant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variant_attributes` ADD CONSTRAINT `product_variant_attributes_attribute_id_fkey` FOREIGN KEY (`attribute_id`) REFERENCES `product_attributes`(`attribute_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_specifications` ADD CONSTRAINT `product_specifications_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_specifications` ADD CONSTRAINT `product_specifications_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`variant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_specifications` ADD CONSTRAINT `product_specifications_uom_id_fkey` FOREIGN KEY (`uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_packagings` ADD CONSTRAINT `product_packagings_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_packagings` ADD CONSTRAINT `product_packagings_package_uom_id_fkey` FOREIGN KEY (`package_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_packagings` ADD CONSTRAINT `product_packagings_weight_uom_id_fkey` FOREIGN KEY (`weight_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE SET NULL ON UPDATE CASCADE;

