ALTER TABLE `tools`
  ADD COLUMN `start_usage_date`      DATE         NULL    AFTER `type`,
  ADD COLUMN `initial_cycle_count`   INT          NOT NULL DEFAULT 0 AFTER `start_usage_date`,
  ADD COLUMN `last_maintenance_date` DATE         NULL    AFTER `total_cycles`,
  ADD COLUMN `remarks`               TEXT         NULL    AFTER `last_maintenance_date`;
