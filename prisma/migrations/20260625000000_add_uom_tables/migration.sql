-- CreateTable
CREATE TABLE `units_of_measure` (
    `uom_id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(50) NOT NULL,
    `symbol` VARCHAR(20) NOT NULL,
    `category` VARCHAR(50) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `units_of_measure_name_key`(`name`),
    UNIQUE INDEX `units_of_measure_symbol_key`(`symbol`),
    PRIMARY KEY (`uom_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `uom_conversions` (
    `conversion_id` INTEGER NOT NULL AUTO_INCREMENT,
    `from_uom_id` INTEGER NOT NULL,
    `to_uom_id` INTEGER NOT NULL,
    `factor` DECIMAL(18, 8) NOT NULL,

    UNIQUE INDEX `uom_conversions_from_uom_id_to_uom_id_key`(`from_uom_id`, `to_uom_id`),
    PRIMARY KEY (`conversion_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `uom_conversions` ADD CONSTRAINT `uom_conversions_from_uom_id_fkey` FOREIGN KEY (`from_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `uom_conversions` ADD CONSTRAINT `uom_conversions_to_uom_id_fkey` FOREIGN KEY (`to_uom_id`) REFERENCES `units_of_measure`(`uom_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
