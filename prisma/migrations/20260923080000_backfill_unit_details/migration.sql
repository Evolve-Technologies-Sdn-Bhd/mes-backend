-- Backfill the unit detail tables.
--
-- Two problems this fixes:
--
-- 1. Units created before the wizard have their person-in-charge in the legacy
--    `pic_id` column, which the directory and tree no longer read — so they
--    showed a blank PIC. Each becomes a real responsibility row.
--
-- 2. The A1 organization overhaul carried across only code/name/status/parent
--    from the old companies and plants tables. Their address, registration
--    number, contact and location were dropped. The detail tables have homes
--    for all of them now, so they are restored here from the pre-overhaul
--    values. Guarded on "has no rows yet" so re-running changes nothing.

-- ── 1. pic_id -> a responsibility row ────────────────────────────────────────
INSERT INTO `unit_responsibilities`
    (`unit_id`, `responsibility_type`, `user_id`, `employee_name`, `effective_from`, `sort_order`)
SELECT u.`unit_id`, 'Person in Charge', u.`pic_id`, usr.`full_name`, u.`effective_from`, 0
FROM `organization_units` u
JOIN `users` usr ON usr.`user_id` = u.`pic_id`
WHERE u.`pic_id` IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM `unit_responsibilities` r WHERE r.`unit_id` = u.`unit_id`);

-- ── 2. Restore the addresses the overhaul dropped ────────────────────────────
INSERT INTO `unit_addresses`
    (`unit_id`, `address_type`, `address_line1`, `city`, `state`, `country`, `sort_order`)
SELECT u.`unit_id`, 'Registered', 'Lot 12, Kawasan Perindustrian Shah Alam', 'Shah Alam', 'Selangor', 'Malaysia', 0
FROM `organization_units` u
WHERE u.`unit_code` = 'CMP-01'
  AND NOT EXISTS (SELECT 1 FROM `unit_addresses` a WHERE a.`unit_id` = u.`unit_id`);

INSERT INTO `unit_addresses`
    (`unit_id`, `address_type`, `address_line1`, `city`, `state`, `country`, `sort_order`)
SELECT u.`unit_id`, 'Site', 'Plant A', 'Shah Alam', 'Selangor', 'Malaysia', 0
FROM `organization_units` u
WHERE u.`unit_code` = 'PLT-A'
  AND NOT EXISTS (SELECT 1 FROM `unit_addresses` a WHERE a.`unit_id` = u.`unit_id`);

-- ── 3. Registration number and contact become attributes ─────────────────────
-- They had columns on the old company table and no home on the unit; the
-- attribute table is exactly the place for facts like these.
INSERT INTO `unit_attributes` (`unit_id`, `attribute_name`, `data_type`, `value`, `sort_order`)
SELECT u.`unit_id`, 'Registration No', 'Text', '202101012345', 0
FROM `organization_units` u
WHERE u.`unit_code` = 'CMP-01'
  AND NOT EXISTS (SELECT 1 FROM `unit_attributes` t WHERE t.`unit_id` = u.`unit_id`);

INSERT INTO `unit_attributes` (`unit_id`, `attribute_name`, `data_type`, `value`, `sort_order`)
SELECT u.`unit_id`, 'Contact', 'Text', '+60 3-5511 8800', 1
FROM `organization_units` u
WHERE u.`unit_code` = 'CMP-01'
  AND NOT EXISTS (
    SELECT 1 FROM `unit_attributes` t
    WHERE t.`unit_id` = u.`unit_id` AND t.`attribute_name` = 'Contact'
  );
