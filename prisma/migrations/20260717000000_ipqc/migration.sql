-- CreateTable
CREATE TABLE `ipqc_records` (
    `ipqc_id` INTEGER NOT NULL AUTO_INCREMENT,
    `ipqc_no` VARCHAR(50) NOT NULL,
    `work_order_id` INTEGER NULL,
    `machine_id` INTEGER NULL,
    `qc_type` VARCHAR(100) NULL,
    `inspector_id` INTEGER NULL,
    `result` VARCHAR(20) NOT NULL DEFAULT 'Pending',
    `remarks` TEXT NULL,
    `photo` LONGTEXT NULL,
    `checked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ipqc_records_ipqc_no_key`(`ipqc_no`),
    INDEX `ipqc_records_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`ipqc_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ipqc_records` ADD CONSTRAINT `ipqc_records_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `prod_work_orders`(`prod_work_order_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ipqc_records` ADD CONSTRAINT `ipqc_records_machine_id_fkey` FOREIGN KEY (`machine_id`) REFERENCES `machines`(`machine_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ipqc_records` ADD CONSTRAINT `ipqc_records_inspector_id_fkey` FOREIGN KEY (`inspector_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
