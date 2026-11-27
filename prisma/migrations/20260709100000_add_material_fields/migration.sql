-- Add flat inventory fields to `materials` (all nullable → safe on existing rows).
ALTER TABLE `materials`
  ADD COLUMN `material_type`    VARCHAR(50)  NULL,
  ADD COLUMN `quantity`         DECIMAL(10,4) NULL,
  ADD COLUMN `unit_of_measure`  VARCHAR(20)  NULL,
  ADD COLUMN `reorder_level`    DECIMAL(10,4) NULL,
  ADD COLUMN `storage_location` VARCHAR(100) NULL,
  ADD COLUMN `batch_no`         VARCHAR(50)  NULL,
  ADD COLUMN `supplier_name`    VARCHAR(100) NULL,
  ADD COLUMN `remarks`          TEXT         NULL;

-- Backfill the seeded materials so the list has real content immediately.
UPDATE `materials` SET `material_type`='Raw Material', `quantity`=200, `unit_of_measure`='kg', `reorder_level`=50,  `storage_location`='Warehouse B', `batch_no`='B-STL-001', `supplier_name`='Metals Inc.'       WHERE `material_code`='MAT001';
UPDATE `materials` SET `material_type`='Raw Material', `quantity`=120, `unit_of_measure`='sheet', `reorder_level`=30, `storage_location`='Warehouse B', `batch_no`='B-ALU-002', `supplier_name`='Metals Inc.'       WHERE `material_code`='MAT002';
UPDATE `materials` SET `material_type`='Raw Material', `quantity`=500, `unit_of_measure`='kg', `reorder_level`=100, `storage_location`='Warehouse A', `batch_no`='B-ABS-003', `supplier_name`='Global Chemicals'   WHERE `material_code`='MAT003';
UPDATE `materials` SET `material_type`='Raw Material', `quantity`=450, `unit_of_measure`='kg', `reorder_level`=100, `storage_location`='Warehouse A', `batch_no`='B-PP-004',  `supplier_name`='Polymer Solutions' WHERE `material_code`='MAT004';
UPDATE `materials` SET `material_type`='Consumable',   `quantity`=80,  `unit_of_measure`='kg', `reorder_level`=100, `storage_location`='Warehouse C', `batch_no`='B-CB-005',  `supplier_name`='Global Chemicals'   WHERE `material_code`='MAT005';
