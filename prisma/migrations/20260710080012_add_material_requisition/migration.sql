-- CreateTable
CREATE TABLE `material_requisitions` (
    `requisition_id` INTEGER NOT NULL AUTO_INCREMENT,
    `requisition_no` VARCHAR(30) NOT NULL,
    `status` ENUM('Draft', 'Pending', 'Approved', 'Rejected', 'Cancelled') NOT NULL DEFAULT 'Draft',
    `requested_by_id` INTEGER NOT NULL,
    `department_id` INTEGER NULL,
    `job_order_id` VARCHAR(50) NULL,
    `requested_date` DATE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `material_requisitions_requisition_no_key`(`requisition_no`),
    PRIMARY KEY (`requisition_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `material_requisition_items` (
    `item_id` INTEGER NOT NULL AUTO_INCREMENT,
    `requisition_id` INTEGER NOT NULL,
    `material_id` INTEGER NULL,
    `material_name` VARCHAR(255) NOT NULL,
    `material_code` VARCHAR(50) NULL,
    `quantity` DECIMAL(10, 4) NOT NULL,
    `uom` VARCHAR(20) NULL,
    `stock_qty` DECIMAL(10, 4) NULL,

    PRIMARY KEY (`item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `material_requisitions` ADD CONSTRAINT `material_requisitions_requested_by_id_fkey` FOREIGN KEY (`requested_by_id`) REFERENCES `users`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_requisitions` ADD CONSTRAINT `material_requisitions_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`department_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_requisition_items` ADD CONSTRAINT `material_requisition_items_requisition_id_fkey` FOREIGN KEY (`requisition_id`) REFERENCES `material_requisitions`(`requisition_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `material_requisition_items` ADD CONSTRAINT `material_requisition_items_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `materials`(`material_id`) ON DELETE SET NULL ON UPDATE CASCADE;
