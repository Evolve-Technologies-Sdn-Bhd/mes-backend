-- CreateTable
CREATE TABLE `dashboards` (
    `dashboard_id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `owner_id` INTEGER NOT NULL,
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'PRIVATE',
    `template_key` VARCHAR(40) NULL,
    `widgets` JSON NULL,
    `layout` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `dashboards_owner_id_idx`(`owner_id`),
    PRIMARY KEY (`dashboard_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dashboard_shares` (
    `dashboard_share_id` INTEGER NOT NULL AUTO_INCREMENT,
    `dashboard_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `access` VARCHAR(10) NOT NULL DEFAULT 'VIEW',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dashboard_shares_user_id_idx`(`user_id`),
    UNIQUE INDEX `dashboard_shares_dashboard_id_user_id_key`(`dashboard_id`, `user_id`),
    PRIMARY KEY (`dashboard_share_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dashboard_views` (
    `dashboard_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `viewed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dashboard_views_user_id_idx`(`user_id`),
    PRIMARY KEY (`dashboard_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `guides` (
    `guide_id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `steps` JSON NOT NULL,
    `audience` VARCHAR(50) NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_by` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`guide_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `guide_progress` (
    `guide_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `done_steps` JSON NOT NULL,
    `dismissed` BOOLEAN NOT NULL DEFAULT false,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `guide_progress_user_id_idx`(`user_id`),
    PRIMARY KEY (`guide_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `dashboards` ADD CONSTRAINT `dashboards_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dashboard_shares` ADD CONSTRAINT `dashboard_shares_dashboard_id_fkey` FOREIGN KEY (`dashboard_id`) REFERENCES `dashboards`(`dashboard_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dashboard_shares` ADD CONSTRAINT `dashboard_shares_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dashboard_views` ADD CONSTRAINT `dashboard_views_dashboard_id_fkey` FOREIGN KEY (`dashboard_id`) REFERENCES `dashboards`(`dashboard_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dashboard_views` ADD CONSTRAINT `dashboard_views_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guide_progress` ADD CONSTRAINT `guide_progress_guide_id_fkey` FOREIGN KEY (`guide_id`) REFERENCES `guides`(`guide_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `guide_progress` ADD CONSTRAINT `guide_progress_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

