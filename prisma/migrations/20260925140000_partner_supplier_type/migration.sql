-- Supplier Profile gains a supplier type and its own remarks field.
--
-- Purely additive: both columns are nullable with no default, so every existing
-- partner keeps exactly what it has. `supplier_remarks` is deliberately its own
-- column rather than reusing `remarks`, which stays the partner-level note shown
-- in Basic Information for any class.

ALTER TABLE `business_partners`
    ADD COLUMN `supplier_type` VARCHAR(60) NULL,
    ADD COLUMN `supplier_remarks` TEXT NULL;
