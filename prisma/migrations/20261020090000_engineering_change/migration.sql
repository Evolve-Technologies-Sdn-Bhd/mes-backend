-- CreateTable
CREATE TABLE `engineering_changes` (
    `engineering_change_id` INTEGER NOT NULL AUTO_INCREMENT,
    `change_no` VARCHAR(30) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `change_type` VARCHAR(30) NOT NULL,
    `description` TEXT NULL,
    `requester` VARCHAR(100) NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `requested_date` DATE NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `engineering_changes_change_no_key`(`change_no`),
    PRIMARY KEY (`engineering_change_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_requests` (
    `ec_request_id` INTEGER NOT NULL AUTO_INCREMENT,
    `change_id` INTEGER NOT NULL,
    `request_no` VARCHAR(30) NOT NULL,
    `current_condition` TEXT NOT NULL,
    `proposed_change` TEXT NOT NULL,
    `change_reason` TEXT NULL,
    `requester` VARCHAR(100) NOT NULL,
    `requested_date` DATE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `engineering_change_requests_request_no_key`(`request_no`),
    INDEX `engineering_change_requests_change_id_idx`(`change_id`),
    PRIMARY KEY (`ec_request_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_objects` (
    `ec_object_id` INTEGER NOT NULL AUTO_INCREMENT,
    `change_id` INTEGER NOT NULL,
    `request_id` INTEGER NULL,
    `object_type` VARCHAR(40) NOT NULL,
    `object_id` INTEGER NULL,
    `object_code` VARCHAR(200) NOT NULL,
    `current_revision` VARCHAR(60) NULL,
    `change_action` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `engineering_change_objects_change_id_idx`(`change_id`),
    INDEX `engineering_change_objects_request_id_idx`(`request_id`),
    PRIMARY KEY (`ec_object_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_impacts` (
    `ec_impact_id` INTEGER NOT NULL AUTO_INCREMENT,
    `change_id` INTEGER NOT NULL,
    `impact_type` VARCHAR(30) NOT NULL,
    `description` TEXT NULL,
    `risk_level` VARCHAR(20) NOT NULL,
    `mitigation_action` TEXT NULL,
    `assessed_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `engineering_change_impacts_change_id_idx`(`change_id`),
    PRIMARY KEY (`ec_impact_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_orders` (
    `ec_order_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_no` VARCHAR(30) NOT NULL,
    `change_id` INTEGER NOT NULL,
    `request_id` INTEGER NULL,
    `title` VARCHAR(200) NOT NULL,
    `person_in_charge` VARCHAR(100) NOT NULL,
    `priority` VARCHAR(20) NOT NULL,
    `planned_start` DATE NOT NULL,
    `planned_end` DATE NULL,
    `instruction` TEXT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Planned',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NULL,

    UNIQUE INDEX `engineering_change_orders_order_no_key`(`order_no`),
    INDEX `engineering_change_orders_change_id_idx`(`change_id`),
    PRIMARY KEY (`ec_order_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_implementations` (
    `ec_implementation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `object_id` INTEGER NULL,
    `object_type` VARCHAR(40) NOT NULL,
    `object_code` VARCHAR(200) NOT NULL,
    `previous_revision` VARCHAR(60) NULL,
    `new_revision` VARCHAR(60) NULL,
    `person_in_charge` VARCHAR(100) NULL,
    `due_date` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Pending',
    `result` TEXT NULL,
    `implemented_by` VARCHAR(100) NULL,
    `verification` VARCHAR(20) NOT NULL DEFAULT 'Pending',
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `engineering_change_implementations_order_id_idx`(`order_id`),
    INDEX `engineering_change_implementations_object_id_idx`(`object_id`),
    PRIMARY KEY (`ec_implementation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_effectivities` (
    `ec_effectivity_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `implementation_id` INTEGER NOT NULL,
    `effectivity_type` VARCHAR(30) NOT NULL,
    `plant_id` INTEGER NOT NULL,
    `product_id` INTEGER NOT NULL,
    `lot_no` VARCHAR(60) NULL,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `engineering_change_effectivities_order_id_idx`(`order_id`),
    INDEX `engineering_change_effectivities_implementation_id_idx`(`implementation_id`),
    INDEX `engineering_change_effectivities_plant_id_idx`(`plant_id`),
    INDEX `engineering_change_effectivities_product_id_idx`(`product_id`),
    PRIMARY KEY (`ec_effectivity_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_notices` (
    `ec_notice_id` INTEGER NOT NULL AUTO_INCREMENT,
    `order_id` INTEGER NOT NULL,
    `notice_no` VARCHAR(30) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `message` TEXT NOT NULL,
    `effective_from` DATETIME(3) NOT NULL,
    `issued_by` VARCHAR(100) NOT NULL,
    `issued_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Draft',
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `engineering_change_notices_notice_no_key`(`notice_no`),
    INDEX `engineering_change_notices_order_id_idx`(`order_id`),
    PRIMARY KEY (`ec_notice_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `engineering_change_histories` (
    `ec_history_id` INTEGER NOT NULL AUTO_INCREMENT,
    `change_id` INTEGER NOT NULL,
    `previous_status` VARCHAR(30) NULL,
    `new_status` VARCHAR(30) NOT NULL,
    `changed_by` VARCHAR(100) NULL,
    `reason` TEXT NULL,
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `engineering_change_histories_change_id_idx`(`change_id`),
    PRIMARY KEY (`ec_history_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `engineering_change_requests` ADD CONSTRAINT `engineering_change_requests_change_id_fkey` FOREIGN KEY (`change_id`) REFERENCES `engineering_changes`(`engineering_change_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_objects` ADD CONSTRAINT `engineering_change_objects_change_id_fkey` FOREIGN KEY (`change_id`) REFERENCES `engineering_changes`(`engineering_change_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_objects` ADD CONSTRAINT `engineering_change_objects_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `engineering_change_requests`(`ec_request_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_impacts` ADD CONSTRAINT `engineering_change_impacts_change_id_fkey` FOREIGN KEY (`change_id`) REFERENCES `engineering_changes`(`engineering_change_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_orders` ADD CONSTRAINT `engineering_change_orders_change_id_fkey` FOREIGN KEY (`change_id`) REFERENCES `engineering_changes`(`engineering_change_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_orders` ADD CONSTRAINT `engineering_change_orders_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `engineering_change_requests`(`ec_request_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_implementations` ADD CONSTRAINT `engineering_change_implementations_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `engineering_change_orders`(`ec_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_implementations` ADD CONSTRAINT `engineering_change_implementations_object_id_fkey` FOREIGN KEY (`object_id`) REFERENCES `engineering_change_objects`(`ec_object_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_effectivities` ADD CONSTRAINT `engineering_change_effectivities_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `engineering_change_orders`(`ec_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_effectivities` ADD CONSTRAINT `engineering_change_effectivities_implementation_id_fkey` FOREIGN KEY (`implementation_id`) REFERENCES `engineering_change_implementations`(`ec_implementation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_effectivities` ADD CONSTRAINT `engineering_change_effectivities_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_effectivities` ADD CONSTRAINT `engineering_change_effectivities_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`product_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_notices` ADD CONSTRAINT `engineering_change_notices_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `engineering_change_orders`(`ec_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `engineering_change_histories` ADD CONSTRAINT `engineering_change_histories_change_id_fkey` FOREIGN KEY (`change_id`) REFERENCES `engineering_changes`(`engineering_change_id`) ON DELETE CASCADE ON UPDATE CASCADE;

