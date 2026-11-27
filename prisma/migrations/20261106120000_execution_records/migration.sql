-- CreateTable
CREATE TABLE `terminal_job_histories` (
    `terminal_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `job_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(20) NOT NULL,
    `new_status` VARCHAR(20) NOT NULL,
    `reason` VARCHAR(80) NULL,
    `changed_by` VARCHAR(100) NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `terminal_job_histories_job_id_idx`(`job_id`),
    PRIMARY KEY (`terminal_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `execution_corrections` (
    `execution_correction_id` INTEGER NOT NULL AUTO_INCREMENT,
    `correction_no` VARCHAR(20) NOT NULL,
    `job_id` INTEGER NOT NULL,
    `entity` VARCHAR(30) NOT NULL,
    `record_ref` VARCHAR(40) NOT NULL,
    `field` VARCHAR(30) NOT NULL,
    `recorded_value` VARCHAR(120) NOT NULL,
    `corrected_value` VARCHAR(120) NOT NULL,
    `reason` VARCHAR(80) NOT NULL,
    `remarks` TEXT NULL,
    `approved_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `execution_corrections_correction_no_key`(`correction_no`),
    INDEX `execution_corrections_job_id_idx`(`job_id`),
    INDEX `execution_corrections_record_ref_idx`(`record_ref`),
    PRIMARY KEY (`execution_correction_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `terminal_job_histories` ADD CONSTRAINT `terminal_job_histories_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `terminal_jobs`(`terminal_job_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `execution_corrections` ADD CONSTRAINT `execution_corrections_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `terminal_jobs`(`terminal_job_id`) ON DELETE CASCADE ON UPDATE CASCADE;

