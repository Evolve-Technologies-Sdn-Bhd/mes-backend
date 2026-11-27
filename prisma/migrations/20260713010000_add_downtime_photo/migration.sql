-- Optional evidence image for a downtime event, stored as a data URL.
ALTER TABLE `downtime_events` ADD COLUMN `photo` LONGTEXT NULL;
