-- The Configuration Overview shows a named approval workflow per reason code
-- ("Scrap Approval", "Engineering Approval"), which the boolean alone cannot
-- carry. Additive and nullable.

-- AlterTable
ALTER TABLE `reason_codes` ADD COLUMN `approval_workflow_name` VARCHAR(120) NULL;

