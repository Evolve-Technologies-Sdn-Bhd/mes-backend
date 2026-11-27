-- CreateTable
CREATE TABLE `report_generations` (
    `report_generation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `ref_no` VARCHAR(20) NOT NULL,
    `group_key` VARCHAR(60) NOT NULL,
    `report_key` VARCHAR(60) NOT NULL,
    `report_name` VARCHAR(150) NOT NULL,
    `filters` JSON NOT NULL,
    `filter_summary` JSON NULL,
    `row_count` INTEGER NOT NULL DEFAULT 0,
    `generated_by` VARCHAR(100) NULL,
    `generated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `report_generations_ref_no_key`(`ref_no`),
    INDEX `report_generations_report_key_idx`(`report_key`),
    PRIMARY KEY (`report_generation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `report_outputs` (
    `report_output_id` INTEGER NOT NULL AUTO_INCREMENT,
    `generation_id` INTEGER NOT NULL,
    `format` VARCHAR(10) NOT NULL,
    `view` VARCHAR(20) NOT NULL,
    `printed_by` VARCHAR(100) NULL,
    `printed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `report_outputs_generation_id_idx`(`generation_id`),
    PRIMARY KEY (`report_output_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `report_outputs` ADD CONSTRAINT `report_outputs_generation_id_fkey` FOREIGN KEY (`generation_id`) REFERENCES `report_generations`(`report_generation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

