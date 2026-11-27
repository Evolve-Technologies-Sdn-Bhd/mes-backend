-- CreateTable
CREATE TABLE `oqc_records` (
    `oqc_id` INTEGER NOT NULL AUTO_INCREMENT,
    `oqc_no` VARCHAR(50) NOT NULL,
    `work_order_id` INTEGER NULL,
    `product_code` VARCHAR(50) NULL,
    `product_name` VARCHAR(150) NULL,
    `inspector_id` INTEGER NULL,
    `parameters` JSON NULL,
    `result` VARCHAR(20) NOT NULL DEFAULT 'Pending',
    `photos` JSON NULL,
    `remarks` TEXT NULL,
    `checked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `oqc_records_oqc_no_key`(`oqc_no`),
    INDEX `oqc_records_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`oqc_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `oqc_records` ADD CONSTRAINT `oqc_records_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `prod_work_orders`(`prod_work_order_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `oqc_records` ADD CONSTRAINT `oqc_records_inspector_id_fkey` FOREIGN KEY (`inspector_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
