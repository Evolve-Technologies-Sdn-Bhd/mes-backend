ALTER TABLE `moulds`
  ADD COLUMN `last_used_date` DATE NULL AFTER `status`,
  ADD COLUMN `remarks`        TEXT NULL AFTER `last_used_date`;
