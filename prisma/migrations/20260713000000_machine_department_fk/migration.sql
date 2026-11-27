-- Add the FK column, backfill from the old free-text department, then drop it.
ALTER TABLE `machines` ADD COLUMN `department_id` INTEGER NULL;

-- Best-effort backfill: match the old department string to a departments row.
UPDATE `machines` m
  JOIN `departments` d ON m.`department` = d.`department_name`
  SET m.`department_id` = d.`department_id`;

ALTER TABLE `machines` DROP COLUMN `department`;

-- AddForeignKey
ALTER TABLE `machines` ADD CONSTRAINT `machines_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`department_id`) ON DELETE SET NULL ON UPDATE CASCADE;
