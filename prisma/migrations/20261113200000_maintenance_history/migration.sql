-- CreateTable
CREATE TABLE `mwo_vendor_services` (
    `mwo_vendor_service_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `supplier_id` INTEGER NOT NULL,
    `description` VARCHAR(200) NOT NULL,
    `qty` DECIMAL(10, 2) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `service_date` DATETIME(3) NOT NULL,
    `invoice_ref` VARCHAR(60) NULL,
    `files` JSON NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `mwo_vendor_services_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`mwo_vendor_service_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_warranty_claims` (
    `warranty_claim_id` INTEGER NOT NULL AUTO_INCREMENT,
    `asset_id` INTEGER NOT NULL,
    `work_order_id` INTEGER NULL,
    `supplier_id` INTEGER NOT NULL,
    `claim_date` DATE NOT NULL,
    `component` VARCHAR(100) NULL,
    `description` VARCHAR(255) NOT NULL,
    `claim_amount` DECIMAL(18, 2) NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `decision_date` DATE NULL,
    `decision_remarks` VARCHAR(255) NULL,
    `files` JSON NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `maintenance_warranty_claims_asset_id_idx`(`asset_id`),
    PRIMARY KEY (`warranty_claim_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_documents` (
    `maintenance_document_id` INTEGER NOT NULL AUTO_INCREMENT,
    `asset_id` INTEGER NOT NULL,
    `document_name` VARCHAR(150) NOT NULL,
    `document_type` VARCHAR(30) NOT NULL,
    `related_type` VARCHAR(30) NOT NULL,
    `related_id` INTEGER NULL,
    `file` JSON NOT NULL,
    `remarks` VARCHAR(255) NULL,
    `uploaded_by` VARCHAR(100) NULL,
    `uploaded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `maintenance_documents_asset_id_idx`(`asset_id`),
    PRIMARY KEY (`maintenance_document_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

