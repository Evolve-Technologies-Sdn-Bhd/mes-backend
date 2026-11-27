-- Reject / Scrap records against a work order (ProdWorkOrder), with optional
-- photo evidence stored as base64 data URLs in a JSON array.
CREATE TABLE `reject_records` (
    `reject_id` INTEGER NOT NULL AUTO_INCREMENT,
    `reject_no` VARCHAR(40) NOT NULL,
    `work_order_id` INTEGER NULL,
    `product_code` VARCHAR(50) NULL,
    `product_name` VARCHAR(150) NULL,
    `machine_id` INTEGER NULL,
    `inspector_id` INTEGER NULL,
    `reason` VARCHAR(255) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Pending Review',
    `photos` JSON NULL,
    `remarks` TEXT NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reject_records_reject_no_key`(`reject_no`),
    PRIMARY KEY (`reject_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `scrap_records` (
    `scrap_id` INTEGER NOT NULL AUTO_INCREMENT,
    `scrap_no` VARCHAR(40) NOT NULL,
    `work_order_id` INTEGER NULL,
    `product_code` VARCHAR(50) NULL,
    `product_name` VARCHAR(150) NULL,
    `process_step` VARCHAR(100) NULL,
    `inspector_id` INTEGER NULL,
    `reason` VARCHAR(255) NULL,
    `quantity` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Pending Disposal',
    `photos` JSON NULL,
    `remarks` TEXT NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `scrap_records_scrap_no_key`(`scrap_no`),
    PRIMARY KEY (`scrap_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `reject_records` ADD CONSTRAINT `reject_records_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `prod_work_orders`(`prod_work_order_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `reject_records` ADD CONSTRAINT `reject_records_machine_id_fkey` FOREIGN KEY (`machine_id`) REFERENCES `machines`(`machine_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `reject_records` ADD CONSTRAINT `reject_records_inspector_id_fkey` FOREIGN KEY (`inspector_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `scrap_records` ADD CONSTRAINT `scrap_records_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `prod_work_orders`(`prod_work_order_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `scrap_records` ADD CONSTRAINT `scrap_records_inspector_id_fkey` FOREIGN KEY (`inspector_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
