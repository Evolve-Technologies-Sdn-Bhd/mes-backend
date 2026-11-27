-- AlterTable
ALTER TABLE `terminal_jobs` ADD COLUMN `job_type` VARCHAR(20) NOT NULL DEFAULT 'STANDARD',
    ADD COLUMN `rework_qty` DECIMAL(14, 4) NULL;

