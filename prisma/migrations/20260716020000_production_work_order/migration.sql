-- CreateTable: production work order (QR shop-floor order)
CREATE TABLE `prod_work_orders` (
    `prod_work_order_id` INTEGER NOT NULL AUTO_INCREMENT,
    `wo_no` VARCHAR(50) NOT NULL,
    `priority` VARCHAR(20) NULL,
    `created_by_id` INTEGER NULL,
    `date_issued` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `status` VARCHAR(30) NOT NULL DEFAULT 'Issued',
    `bom_list_id` INTEGER NULL,
    `product_code` VARCHAR(50) NULL,
    `product_name` VARCHAR(150) NULL,
    `drawing_rev_id` INTEGER NULL,
    `drawing_rev_no` VARCHAR(30) NULL,
    `po_reference` VARCHAR(50) NULL,
    `qty_requested` INTEGER NULL,
    `qty_available` INTEGER NULL,
    `balance_to_produce` INTEGER NULL,
    `length` DECIMAL(10, 2) NULL,
    `width` DECIMAL(10, 2) NULL,
    `thickness` DECIMAL(10, 2) NULL,
    `cavity` INTEGER NULL,
    `weight_per_shot` DECIMAL(10, 4) NULL,
    `strip_weight` DECIMAL(10, 4) NULL,
    `process_template` VARCHAR(100) NULL,
    `cycle_time` DECIMAL(10, 2) NULL,
    `start_date` DATETIME(3) NULL,
    `end_date` DATETIME(3) NULL,
    `remarks` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `prod_work_orders_wo_no_key`(`wo_no`),
    PRIMARY KEY (`prod_work_order_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: process steps for a work order
CREATE TABLE `prod_work_order_steps` (
    `step_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_order_id` INTEGER NOT NULL,
    `step_no` INTEGER NOT NULL,
    `process_name` VARCHAR(100) NOT NULL,
    `machine_id` INTEGER NULL,
    `tool_id` INTEGER NULL,
    `remark` TEXT NULL,

    INDEX `prod_work_order_steps_work_order_id_idx`(`work_order_id`),
    PRIMARY KEY (`step_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: process templates
CREATE TABLE `process_templates` (
    `process_template_id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `process_templates_name_key`(`name`),
    PRIMARY KEY (`process_template_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `process_template_steps` (
    `template_step_id` INTEGER NOT NULL AUTO_INCREMENT,
    `template_id` INTEGER NOT NULL,
    `step_no` INTEGER NOT NULL,
    `process_name` VARCHAR(100) NOT NULL,
    `remark` TEXT NULL,

    INDEX `process_template_steps_template_id_idx`(`template_id`),
    PRIMARY KEY (`template_step_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Foreign keys
ALTER TABLE `prod_work_orders` ADD CONSTRAINT `prod_work_orders_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `prod_work_orders` ADD CONSTRAINT `prod_work_orders_bom_list_id_fkey` FOREIGN KEY (`bom_list_id`) REFERENCES `bom_lists`(`bom_list_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `prod_work_order_steps` ADD CONSTRAINT `prod_work_order_steps_work_order_id_fkey` FOREIGN KEY (`work_order_id`) REFERENCES `prod_work_orders`(`prod_work_order_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `prod_work_order_steps` ADD CONSTRAINT `prod_work_order_steps_machine_id_fkey` FOREIGN KEY (`machine_id`) REFERENCES `machines`(`machine_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `prod_work_order_steps` ADD CONSTRAINT `prod_work_order_steps_tool_id_fkey` FOREIGN KEY (`tool_id`) REFERENCES `tools`(`tool_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `process_template_steps` ADD CONSTRAINT `process_template_steps_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `process_templates`(`process_template_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Default process templates + their steps
INSERT INTO `process_templates` (`name`) VALUES ('Injection Molding'), ('Stamping'), ('Compounding');
INSERT INTO `process_template_steps` (`template_id`, `step_no`, `process_name`) VALUES
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Injection Molding'), 1, 'Material Loading'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Injection Molding'), 2, 'Heating'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Injection Molding'), 3, 'Injection'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Injection Molding'), 4, 'Cooling'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Injection Molding'), 5, 'Ejection'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Injection Molding'), 6, 'Trimming'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Stamping'), 1, 'Coil Feeding'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Stamping'), 2, 'Blanking'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Stamping'), 3, 'Forming'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Stamping'), 4, 'Piercing'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Stamping'), 5, 'Inspection'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Compounding'), 1, 'Weighing'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Compounding'), 2, 'Mixing'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Compounding'), 3, 'Extrusion'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Compounding'), 4, 'Pelletizing'),
  ((SELECT `process_template_id` FROM `process_templates` WHERE `name` = 'Compounding'), 5, 'QC Sampling');
