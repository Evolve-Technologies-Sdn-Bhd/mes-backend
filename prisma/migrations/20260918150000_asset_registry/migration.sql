-- A4 Asset Registry.
--
-- Merges machines, moulds and tools into one `equipment` table with a
-- self-referencing parent, so what used to be machine>mould and machine>tool is
-- now an arbitrary-depth hierarchy.
--
-- Strategy: RENAME machines -> equipment rather than create-and-copy. That keeps
-- every machine's id, so the nine tables carrying `machine_id` need no remapping
-- at all — only the three mould/tool foreign keys move. Moulds and tools are
-- then inserted as new equipment rows and their old ids remapped.

-- ── 1. machines becomes equipment ────────────────────────────────────────────
ALTER TABLE `machines` RENAME TO `equipment`;

ALTER TABLE `equipment` CHANGE `machine_id` `equipment_id` INTEGER NOT NULL AUTO_INCREMENT;
ALTER TABLE `equipment` CHANGE `machine_code` `equipment_code` VARCHAR(50) NOT NULL;
ALTER TABLE `equipment` CHANGE `name` `equipment_name` VARCHAR(100) NOT NULL;
ALTER TABLE `equipment` CHANGE `process_type` `process` VARCHAR(60) NULL;

-- `type` was a free-text machine category; the registry uses the AssetType enum.
ALTER TABLE `equipment` DROP COLUMN `type`;

ALTER TABLE `equipment`
    ADD COLUMN `asset_type` ENUM('Machine','Mould','Tool') NOT NULL DEFAULT 'Machine',
    ADD COLUMN `manufacturer` VARCHAR(100) NULL,
    ADD COLUMN `model` VARCHAR(100) NULL,
    ADD COLUMN `serial_number` VARCHAR(100) NULL,
    ADD COLUMN `oee_tracked` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `downtime_tracked` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `parent_id` INTEGER NULL;

-- Existing machines are the OEE/downtime-bearing assets; sub-assets default off.
UPDATE `equipment` SET `asset_type` = 'Machine', `oee_tracked` = true, `downtime_tracked` = true;

-- `old_key` maps an absorbed mould/tool back to its source row so the foreign
-- keys below can be remapped. Dropped once that is done.
ALTER TABLE `equipment` ADD COLUMN `old_key` VARCHAR(40) NULL;

-- ── 2. Absorb moulds ─────────────────────────────────────────────────────────
-- `machine_id` on the old row is already an equipment id (ids were preserved by
-- the rename), so it can be used as the parent directly.
INSERT INTO `equipment`
    (`equipment_code`, `equipment_name`, `asset_type`, `parent_id`, `status`, `remarks`,
     `oee_tracked`, `downtime_tracked`, `old_key`)
SELECT m.`identifier`, m.`name`, 'Mould', m.`machine_id`, m.`status`, m.`remarks`,
       false, false, CONCAT('mould:', m.`mould_id`)
FROM `moulds` m;

-- ── 3. Absorb tools ──────────────────────────────────────────────────────────
INSERT INTO `equipment`
    (`equipment_code`, `equipment_name`, `asset_type`, `parent_id`, `status`, `remarks`,
     `oee_tracked`, `downtime_tracked`, `old_key`)
SELECT t.`identifier`, t.`name`, 'Tool', t.`machine_id`, t.`status`, t.`remarks`,
       false, false, CONCAT('tool:', t.`tool_id`)
FROM `tools` t;

-- ── 4. Remap the three mould/tool foreign keys ───────────────────────────────
-- Drop the old constraints first so the values can be rewritten.
ALTER TABLE `production_batches` DROP FOREIGN KEY `production_batches_mould_id_fkey`;
ALTER TABLE `production_batches` DROP FOREIGN KEY `production_batches_tool_id_fkey`;
ALTER TABLE `prod_work_order_steps` DROP FOREIGN KEY `prod_work_order_steps_tool_id_fkey`;

UPDATE `production_batches` b
JOIN `equipment` e ON e.`old_key` = CONCAT('mould:', b.`mould_id`)
SET b.`mould_id` = e.`equipment_id`
WHERE b.`mould_id` IS NOT NULL;

UPDATE `production_batches` b
JOIN `equipment` e ON e.`old_key` = CONCAT('tool:', b.`tool_id`)
SET b.`tool_id` = e.`equipment_id`
WHERE b.`tool_id` IS NOT NULL;

UPDATE `prod_work_order_steps` s
JOIN `equipment` e ON e.`old_key` = CONCAT('tool:', s.`tool_id`)
SET s.`tool_id` = e.`equipment_id`
WHERE s.`tool_id` IS NOT NULL;

-- ── 5. Retire the absorbed tables ────────────────────────────────────────────
DROP TABLE `moulds`;
DROP TABLE `tools`;

ALTER TABLE `equipment` DROP COLUMN `old_key`;

-- ── 6. Re-point every constraint at `equipment` ──────────────────────────────
-- The nine machine_id constraints still name `machines`; MySQL followed the
-- rename, but they are recreated here so their definitions read correctly.
ALTER TABLE `equipment`
    ADD CONSTRAINT `equipment_parent_id_fkey`
    FOREIGN KEY (`parent_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `production_batches`
    ADD CONSTRAINT `production_batches_mould_id_fkey`
    FOREIGN KEY (`mould_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `production_batches`
    ADD CONSTRAINT `production_batches_tool_id_fkey`
    FOREIGN KEY (`tool_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `prod_work_order_steps`
    ADD CONSTRAINT `prod_work_order_steps_tool_id_fkey`
    FOREIGN KEY (`tool_id`) REFERENCES `equipment`(`equipment_id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `equipment_parent_id_idx` ON `equipment`(`parent_id`);
CREATE INDEX `equipment_asset_type_idx` ON `equipment`(`asset_type`);

-- ── 7. Rename the constraints and index the table inherited from `machines` ──
-- MySQL carries these across a RENAME unchanged, so they would still read
-- `machines_*` and show as drift against the schema.
ALTER TABLE `equipment` DROP FOREIGN KEY `machines_department_id_fkey`;
ALTER TABLE `equipment` DROP FOREIGN KEY `machines_organization_unit_id_fkey`;

ALTER TABLE `equipment`
    ADD CONSTRAINT `equipment_department_id_fkey`
    FOREIGN KEY (`department_id`) REFERENCES `departments`(`department_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `equipment`
    ADD CONSTRAINT `equipment_organization_unit_id_fkey`
    FOREIGN KEY (`organization_unit_id`) REFERENCES `organization_units`(`unit_id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `equipment` RENAME INDEX `machines_machine_code_key` TO `equipment_equipment_code_key`;
