-- Link a work order to a customer (master data).
ALTER TABLE `prod_work_orders` ADD COLUMN `customer_id` INTEGER NULL;

ALTER TABLE `prod_work_orders` ADD CONSTRAINT `prod_work_orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`customer_id`) ON DELETE SET NULL ON UPDATE CASCADE;
