-- Terminology fix: the concept is "partner class", not "partner role".
-- Pure rename — the table, its rows and every relationship are unchanged.

ALTER TABLE `partner_roles` RENAME TO `partner_classes`;

ALTER TABLE `partner_classes`
    CHANGE `partner_role_id` `partner_class_id` INTEGER NOT NULL AUTO_INCREMENT;

ALTER TABLE `partner_classes`
    CHANGE `role` `class_type` ENUM('Supplier','Customer','Subcontractor','Service Provider','Manufacturer') NOT NULL;

-- Constraints and indexes keep their old names through a rename, so they are
-- renamed too or they would read as drift against the schema.
ALTER TABLE `partner_classes` DROP FOREIGN KEY `partner_roles_partner_id_fkey`;
ALTER TABLE `partner_classes` DROP FOREIGN KEY `partner_roles_category_id_fkey`;

ALTER TABLE `partner_classes` RENAME INDEX `partner_roles_partner_id_role_key` TO `partner_classes_partner_id_class_type_key`;
ALTER TABLE `partner_classes` RENAME INDEX `partner_roles_role_idx` TO `partner_classes_class_type_idx`;
ALTER TABLE `partner_classes` RENAME INDEX `partner_roles_category_id_fkey` TO `partner_classes_category_id_fkey`;

ALTER TABLE `partner_classes`
    ADD CONSTRAINT `partner_classes_partner_id_fkey`
    FOREIGN KEY (`partner_id`) REFERENCES `business_partners`(`partner_id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `partner_classes`
    ADD CONSTRAINT `partner_classes_category_id_fkey`
    FOREIGN KEY (`category_id`) REFERENCES `partner_categories`(`category_id`) ON DELETE SET NULL ON UPDATE CASCADE;
