-- CreateTable
CREATE TABLE `operator_terminals` (
    `terminal_id` INTEGER NOT NULL AUTO_INCREMENT,
    `terminal_code` VARCHAR(30) NOT NULL,
    `terminal_name` VARCHAR(120) NOT NULL,
    `terminal_type` VARCHAR(20) NOT NULL DEFAULT 'MACHINE',
    `work_center_id` INTEGER NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `operator_terminals_terminal_code_key`(`terminal_code`),
    INDEX `operator_terminals_work_center_id_idx`(`work_center_id`),
    PRIMARY KEY (`terminal_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `terminal_jobs` (
    `terminal_job_id` INTEGER NOT NULL AUTO_INCREMENT,
    `job_no` VARCHAR(30) NOT NULL,
    `terminal_id` INTEGER NOT NULL,
    `work_order_id` INTEGER NOT NULL,
    `operation_id` INTEGER NOT NULL,
    `machine_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SETUP',
    `pause_reason` VARCHAR(40) NULL,
    `try_run_in` DECIMAL(14, 4) NULL,
    `try_run_ok` DECIMAL(14, 4) NULL,
    `try_run_ng` DECIMAL(14, 4) NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `production_started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,

    UNIQUE INDEX `terminal_jobs_job_no_key`(`job_no`),
    INDEX `terminal_jobs_terminal_id_status_idx`(`terminal_id`, `status`),
    INDEX `terminal_jobs_work_order_id_idx`(`work_order_id`),
    INDEX `terminal_jobs_operation_id_idx`(`operation_id`),
    INDEX `terminal_jobs_machine_id_idx`(`machine_id`),
    PRIMARY KEY (`terminal_job_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `terminal_job_sessions` (
    `terminal_session_id` INTEGER NOT NULL AUTO_INCREMENT,
    `job_id` INTEGER NOT NULL,
    `worker_id` INTEGER NULL,
    `worker_name` VARCHAR(100) NOT NULL,
    `scan_in` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `scan_out` DATETIME(3) NULL,
    `output_qty` DECIMAL(14, 4) NOT NULL DEFAULT 0,

    INDEX `terminal_job_sessions_job_id_idx`(`job_id`),
    INDEX `terminal_job_sessions_worker_id_idx`(`worker_id`),
    PRIMARY KEY (`terminal_session_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `terminal_job_materials` (
    `terminal_material_id` INTEGER NOT NULL AUTO_INCREMENT,
    `job_id` INTEGER NOT NULL,
    `material_id` INTEGER NOT NULL,
    `lot_no` VARCHAR(60) NOT NULL,
    `recorded_qty` DECIMAL(14, 4) NOT NULL,
    `balance_qty` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `uom_code` VARCHAR(20) NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `terminal_job_materials_job_id_idx`(`job_id`),
    INDEX `terminal_job_materials_material_id_idx`(`material_id`),
    PRIMARY KEY (`terminal_material_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `terminal_events` (
    `terminal_event_id` INTEGER NOT NULL AUTO_INCREMENT,
    `terminal_id` INTEGER NOT NULL,
    `job_id` INTEGER NULL,
    `work_order_id` INTEGER NULL,
    `event_type` VARCHAR(30) NOT NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'CLOSED',
    `reason` VARCHAR(80) NULL,
    `details` JSON NULL,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `closed_at` DATETIME(3) NULL,

    INDEX `terminal_events_terminal_id_event_type_status_idx`(`terminal_id`, `event_type`, `status`),
    INDEX `terminal_events_job_id_idx`(`job_id`),
    INDEX `terminal_events_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`terminal_event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `operator_terminals` ADD CONSTRAINT `operator_terminals_work_center_id_fkey` FOREIGN KEY (`work_center_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_jobs` ADD CONSTRAINT `terminal_jobs_terminal_id_fkey` FOREIGN KEY (`terminal_id`) REFERENCES `operator_terminals`(`terminal_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_jobs` ADD CONSTRAINT `terminal_jobs_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_jobs` ADD CONSTRAINT `terminal_jobs_operation_id_fkey` FOREIGN KEY (`operation_id`) REFERENCES `planned_work_order_operations`(`pwo_operation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_jobs` ADD CONSTRAINT `terminal_jobs_machine_id_fkey` FOREIGN KEY (`machine_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_job_sessions` ADD CONSTRAINT `terminal_job_sessions_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `terminal_jobs`(`terminal_job_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_job_sessions` ADD CONSTRAINT `terminal_job_sessions_worker_id_fkey` FOREIGN KEY (`worker_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_job_materials` ADD CONSTRAINT `terminal_job_materials_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `terminal_jobs`(`terminal_job_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_job_materials` ADD CONSTRAINT `terminal_job_materials_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_events` ADD CONSTRAINT `terminal_events_terminal_id_fkey` FOREIGN KEY (`terminal_id`) REFERENCES `operator_terminals`(`terminal_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_events` ADD CONSTRAINT `terminal_events_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `terminal_jobs`(`terminal_job_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `terminal_events` ADD CONSTRAINT `terminal_events_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `planned_work_orders`(`planned_work_order_id`) ON DELETE SET NULL ON UPDATE CASCADE;

