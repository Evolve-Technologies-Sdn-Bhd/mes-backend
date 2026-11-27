-- Add `email` to users. Existing rows are backfilled with `<username>@mes.local`
-- before the NOT NULL + UNIQUE constraints are enforced, so the migration is
-- safe to run against a populated table.

-- 1. Add as nullable
ALTER TABLE `users` ADD COLUMN `email` VARCHAR(100) NULL;

-- 2. Backfill existing users
UPDATE `users` SET `email` = CONCAT(`username`, '@mes.local') WHERE `email` IS NULL;

-- 3. Enforce NOT NULL
ALTER TABLE `users` MODIFY `email` VARCHAR(100) NOT NULL;

-- 4. Enforce uniqueness
CREATE UNIQUE INDEX `users_email_key` ON `users`(`email`);
