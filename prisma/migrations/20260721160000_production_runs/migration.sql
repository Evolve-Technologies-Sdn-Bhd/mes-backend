-- Production execution: one run = one operator working one process step of a
-- work order on one machine. Started by scanning the work order QR.
CREATE TABLE `production_runs` (
    `run_id` INTEGER NOT NULL AUTO_INCREMENT,
    `run_no` VARCHAR(40) NOT NULL,
    `work_order_id` INTEGER NOT NULL,
    `step_id` INTEGER NULL,
    `machine_id` INTEGER NULL,
    `operator_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Running',
    `qty_good` INTEGER NOT NULL DEFAULT 0,
    `qty_reject` INTEGER NOT NULL DEFAULT 0,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ended_at` DATETIME(3) NULL,
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `production_runs_run_no_key`(`run_no`),
    INDEX `production_runs_work_order_id_status_idx`(`work_order_id`, `status`),
    PRIMARY KEY (`run_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `production_runs` ADD CONSTRAINT `production_runs_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `prod_work_orders`(`prod_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `production_runs` ADD CONSTRAINT `production_runs_step_id_fkey` FOREIGN KEY (`step_id`) REFERENCES `prod_work_order_steps`(`step_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `production_runs` ADD CONSTRAINT `production_runs_machine_id_fkey` FOREIGN KEY (`machine_id`) REFERENCES `machines`(`machine_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `production_runs` ADD CONSTRAINT `production_runs_operator_id_fkey` FOREIGN KEY (`operator_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
