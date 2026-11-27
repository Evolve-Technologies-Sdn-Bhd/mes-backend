-- Material actually consumed on a production run. Issued quantity comes from the
-- work order's approved material requisition; the operator submits qty used and
-- the balance is what returns to the store.
CREATE TABLE `production_run_materials` (
    `run_material_id` INTEGER NOT NULL AUTO_INCREMENT,
    `run_id` INTEGER NOT NULL,
    `material_id` INTEGER NULL,
    `material_code` VARCHAR(50) NULL,
    `material_name` VARCHAR(150) NOT NULL,
    `uom` VARCHAR(20) NULL,
    `qty_issued` DECIMAL(10, 4) NOT NULL DEFAULT 0,
    `qty_used` DECIMAL(10, 4) NOT NULL DEFAULT 0,
    `qty_balance` DECIMAL(10, 4) NOT NULL DEFAULT 0,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `production_run_materials_run_id_idx`(`run_id`),
    PRIMARY KEY (`run_material_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `production_run_materials` ADD CONSTRAINT `production_run_materials_run_id_fkey` FOREIGN KEY (`run_id`) REFERENCES `production_runs`(`run_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `production_run_materials` ADD CONSTRAINT `production_run_materials_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;
