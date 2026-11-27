-- CreateTable
CREATE TABLE `material_reversals` (
    `material_reversal_id` INTEGER NOT NULL AUTO_INCREMENT,
    `reversal_no` VARCHAR(20) NOT NULL,
    `consumption_id` INTEGER NOT NULL,
    `reversed_qty` DECIMAL(14, 4) NOT NULL,
    `reason` VARCHAR(40) NOT NULL,
    `remarks` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `created_by` VARCHAR(100) NULL,
    `approved_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_reversals_reversal_no_key`(`reversal_no`),
    INDEX `material_reversals_consumption_id_idx`(`consumption_id`),
    PRIMARY KEY (`material_reversal_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `material_reversals` ADD CONSTRAINT `material_reversals_consumption_id_fkey` FOREIGN KEY (`consumption_id`) REFERENCES `terminal_job_materials`(`terminal_material_id`) ON DELETE CASCADE ON UPDATE CASCADE;

