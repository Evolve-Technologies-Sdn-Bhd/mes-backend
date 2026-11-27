-- Suppliers: enrich into a proper master-data record.
ALTER TABLE `suppliers`
  ADD COLUMN `supplier_code` VARCHAR(50) NULL,
  ADD COLUMN `contact_person` VARCHAR(100) NULL,
  ADD COLUMN `phone` VARCHAR(30) NULL,
  ADD COLUMN `email` VARCHAR(100) NULL,
  ADD COLUMN `address` VARCHAR(255) NULL,
  ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

CREATE UNIQUE INDEX `suppliers_supplier_code_key` ON `suppliers`(`supplier_code`);

-- Customers master-data table.
CREATE TABLE `customers` (
    `customer_id` INTEGER NOT NULL AUTO_INCREMENT,
    `customer_code` VARCHAR(50) NULL,
    `customer_name` VARCHAR(100) NOT NULL,
    `contact_person` VARCHAR(100) NULL,
    `phone` VARCHAR(30) NULL,
    `email` VARCHAR(100) NULL,
    `address` VARCHAR(255) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `customers_customer_code_key`(`customer_code`),
    PRIMARY KEY (`customer_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
