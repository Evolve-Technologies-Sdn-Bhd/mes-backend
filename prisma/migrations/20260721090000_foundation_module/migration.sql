-- A1 Organization Structure ---------------------------------------------------
CREATE TABLE `companies` (
    `company_id` INTEGER NOT NULL AUTO_INCREMENT,
    `company_code` VARCHAR(30) NOT NULL,
    `company_name` VARCHAR(150) NOT NULL,
    `registration_no` VARCHAR(60) NULL,
    `address` TEXT NULL,
    `contact` VARCHAR(100) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `companies_company_code_key`(`company_code`),
    PRIMARY KEY (`company_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `plants` (
    `plant_id` INTEGER NOT NULL AUTO_INCREMENT,
    `plant_code` VARCHAR(30) NOT NULL,
    `plant_name` VARCHAR(150) NOT NULL,
    `company_id` INTEGER NULL,
    `location` VARCHAR(150) NULL,
    `manager_id` INTEGER NULL,
    `timezone` VARCHAR(60) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `plants_plant_code_key`(`plant_code`),
    PRIMARY KEY (`plant_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `production_areas` (
    `area_id` INTEGER NOT NULL AUTO_INCREMENT,
    `area_code` VARCHAR(30) NOT NULL,
    `area_name` VARCHAR(150) NOT NULL,
    `plant_id` INTEGER NULL,
    `type` VARCHAR(60) NULL,
    `responsible_id` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `production_areas_area_code_key`(`area_code`),
    PRIMARY KEY (`area_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `production_lines` (
    `line_id` INTEGER NOT NULL AUTO_INCREMENT,
    `line_code` VARCHAR(30) NOT NULL,
    `line_name` VARCHAR(150) NOT NULL,
    `area_id` INTEGER NULL,
    `capacity` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `production_lines_line_code_key`(`line_code`),
    PRIMARY KEY (`line_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `work_centers` (
    `work_center_id` INTEGER NOT NULL AUTO_INCREMENT,
    `work_center_code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `line_id` INTEGER NULL,
    `process_type` VARCHAR(60) NULL,
    `capacity` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `work_centers_work_center_code_key`(`work_center_code`),
    PRIMARY KEY (`work_center_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- A2 Shift & Calendar ---------------------------------------------------------
CREATE TABLE `shifts` (
    `shift_id` INTEGER NOT NULL AUTO_INCREMENT,
    `shift_code` VARCHAR(30) NOT NULL,
    `shift_name` VARCHAR(100) NOT NULL,
    `start_time` VARCHAR(5) NOT NULL,
    `end_time` VARCHAR(5) NOT NULL,
    `break_duration` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `shifts_shift_code_key`(`shift_code`),
    PRIMARY KEY (`shift_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `working_calendar` (
    `calendar_id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `shift_id` INTEGER NULL,
    `day_type` VARCHAR(20) NOT NULL DEFAULT 'Working',
    `overtime` DECIMAL(5, 2) NULL,
    `remarks` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `working_calendar_date_shift_id_key`(`date`, `shift_id`),
    PRIMARY KEY (`calendar_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- A3 Resource Management ------------------------------------------------------
CREATE TABLE `employee_skills` (
    `skill_id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `skill_type` VARCHAR(30) NOT NULL DEFAULT 'Process',
    `skill_name` VARCHAR(100) NOT NULL,
    `level` VARCHAR(30) NOT NULL DEFAULT 'Beginner',
    `expiry_date` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`skill_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `certifications` (
    `certification_id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `issued_by` VARCHAR(150) NULL,
    `issued_date` DATE NULL,
    `expiry_date` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Valid',
    `remarks` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`certification_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Users: employee number ------------------------------------------------------
ALTER TABLE `users` ADD COLUMN `employee_no` VARCHAR(30) NULL;
CREATE UNIQUE INDEX `users_employee_no_key` ON `users`(`employee_no`);

-- A4 Machine master extensions ------------------------------------------------
ALTER TABLE `machines`
    ADD COLUMN `work_center_id` INTEGER NULL,
    ADD COLUMN `capacity` INTEGER NULL,
    ADD COLUMN `process_type` VARCHAR(60) NULL;

-- Widen asset status for machines (additive; tools/moulds unaffected)
ALTER TABLE `machines` MODIFY `status` ENUM('Available', 'In Use', 'Down', 'Maintenance', 'Running', 'Breakdown', 'Inactive') NOT NULL;
ALTER TABLE `tools` MODIFY `status` ENUM('Available', 'In Use', 'Down', 'Maintenance', 'Running', 'Breakdown', 'Inactive') NOT NULL;
ALTER TABLE `moulds` MODIFY `status` ENUM('Available', 'In Use', 'Down', 'Maintenance', 'Running', 'Breakdown', 'Inactive') NOT NULL;

-- Foreign keys ----------------------------------------------------------------
ALTER TABLE `plants` ADD CONSTRAINT `plants_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`company_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `plants` ADD CONSTRAINT `plants_manager_id_fkey` FOREIGN KEY (`manager_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `production_areas` ADD CONSTRAINT `production_areas_plant_id_fkey` FOREIGN KEY (`plant_id`) REFERENCES `plants`(`plant_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `production_areas` ADD CONSTRAINT `production_areas_responsible_id_fkey` FOREIGN KEY (`responsible_id`) REFERENCES `users`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `production_lines` ADD CONSTRAINT `production_lines_area_id_fkey` FOREIGN KEY (`area_id`) REFERENCES `production_areas`(`area_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `work_centers` ADD CONSTRAINT `work_centers_line_id_fkey` FOREIGN KEY (`line_id`) REFERENCES `production_lines`(`line_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `working_calendar` ADD CONSTRAINT `working_calendar_shift_id_fkey` FOREIGN KEY (`shift_id`) REFERENCES `shifts`(`shift_id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `employee_skills` ADD CONSTRAINT `employee_skills_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `certifications` ADD CONSTRAINT `certifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `machines` ADD CONSTRAINT `machines_work_center_id_fkey` FOREIGN KEY (`work_center_id`) REFERENCES `work_centers`(`work_center_id`) ON DELETE SET NULL ON UPDATE CASCADE;
