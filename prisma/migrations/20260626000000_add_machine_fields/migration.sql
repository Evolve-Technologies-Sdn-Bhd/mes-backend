ALTER TABLE `machines`
  ADD COLUMN `type`          VARCHAR(50)  NULL AFTER `name`,
  ADD COLUMN `purchase_date` DATE         NULL AFTER `location`,
  ADD COLUMN `remarks`       TEXT         NULL AFTER `purchase_date`;
