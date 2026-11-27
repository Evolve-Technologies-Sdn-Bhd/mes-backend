-- Packing of finished goods against a work order (ProdWorkOrder).
CREATE TABLE `packing_entries` (
    `packing_id` INTEGER NOT NULL AUTO_INCREMENT,
    `packing_no` VARCHAR(40) NOT NULL,
    `work_order_id` INTEGER NULL,
    `product_code` VARCHAR(50) NULL,
    `product_name` VARCHAR(150) NULL,
    `packed_by_id` INTEGER NULL,
    `package_type` VARCHAR(50) NULL,
    `qty_packed` INTEGER NOT NULL DEFAULT 0,
    `label_status` VARCHAR(20) NOT NULL DEFAULT 'Pending',
    `remarks` TEXT NULL,
    `packed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `packing_entries_packing_no_key`(`packing_no`),
    PRIMARY KEY (`packing_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `packing_entries` ADD CONSTRAINT `packing_entries_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `prod_work_orders`(`prod_work_order_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `packing_entries` ADD CONSTRAINT `packing_entries_packed_by_id_fkey` FOREIGN KEY (`packed_by_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
