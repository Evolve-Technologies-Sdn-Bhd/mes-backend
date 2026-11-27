-- Per-user accent color preference (nullable → safe on existing rows).
ALTER TABLE `users` ADD COLUMN `theme_color` VARCHAR(20) NULL;
