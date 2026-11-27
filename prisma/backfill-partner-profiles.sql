-- Fills in the business partner fields that the profile overhaul added but had
-- no data for: supplier/customer type, priority, the quality switches, the
-- contact details the old single-contact column never held, split-out addresses,
-- and delivery routes.
--
-- NOT a migration — this is data, not schema. Run it once against an existing
-- database; `prisma/seed.ts` carries the same values so a fresh seed matches.
--
-- Registration numbers, tax numbers, websites, postcodes and mobile numbers are
-- PLACEHOLDERS in the right format, not real details. Replace them with the real
-- ones as they come in.
--
-- Keyed on partner_code rather than id so it does not depend on insert order,
-- and safe to re-run: every statement is an idempotent UPDATE or a guarded
-- INSERT.

-- ── Suppliers ───────────────────────────────────────────────────────────────
-- All three supply raw materials (resins, carbon black, steel, aluminium), so
-- they share a supplier type; the quality requirements differ by what they ship.
UPDATE `business_partners` SET
    `supplier_type` = 'Raw Material Supplier',
    `lead_time_days` = 14,
    `preferred` = true,
    `supplier_remarks` = 'Bulk chemical supply. COA required per batch.',
    `registration_no` = '199801001234 (456789-A)',
    `tax_number` = 'W10-1808-31000101',
    `website_url` = 'https://globalchem.com',
    -- Chemicals: certificate of analysis per batch, and inspect on arrival.
    `incoming_inspection_required` = true,
    `coa_required_from_supplier` = true,
    `supplier_audit_required` = true
WHERE `partner_code` = 'SUP001';

UPDATE `business_partners` SET
    `supplier_type` = 'Raw Material Supplier',
    `lead_time_days` = 21,
    `preferred` = false,
    `supplier_remarks` = 'Long lead time — order against forecast, not demand.',
    `registration_no` = '200501005678 (698745-K)',
    `tax_number` = 'W10-1808-31000102',
    `website_url` = 'https://metalsinc.com',
    -- Metals: mill certificate of conformance rather than an analysis.
    `incoming_inspection_required` = true,
    `coc_required_from_supplier` = true
WHERE `partner_code` = 'SUP002';

UPDATE `business_partners` SET
    `supplier_type` = 'Raw Material Supplier',
    `lead_time_days` = 10,
    `preferred` = true,
    `supplier_remarks` = 'Shortest lead time of the resin suppliers.',
    `registration_no` = '201201009012 (987654-P)',
    `tax_number` = 'W10-1808-31000103',
    `website_url` = 'https://polymersol.com',
    `incoming_inspection_required` = true,
    `coa_required_from_supplier` = true
WHERE `partner_code` = 'SUP003';

-- ── Customers ───────────────────────────────────────────────────────────────
UPDATE `business_partners` SET
    `customer_type` = 'OEM Customer',
    `priority_level` = 'High',
    `preferred_customer` = true,
    `delivery_requirement` = 'Palletised, labelled per customer spec. No mixed batches.',
    `customer_remarks` = 'Automotive tier 1 — PPAP and full traceability apply.',
    `registration_no` = '200301003456 (612345-M)',
    `tax_number` = 'W10-1808-31000201',
    `website_url` = 'https://autoparts.my',
    -- Automotive: the full paperwork set.
    `final_inspection_required` = true,
    `coc_required_by_customer` = true,
    `inspection_report_required` = true,
    `sample_approval_required` = true,
    `ppap_required` = true,
    `traceability_required` = true
WHERE `partner_code` = 'CUST001';

UPDATE `business_partners` SET
    `customer_type` = 'Distributor',
    `priority_level` = 'Medium',
    `preferred_customer` = false,
    `delivery_requirement` = 'Carton packed, 24 per carton. Delivery window Mon-Thu.',
    `customer_remarks` = 'Consolidated monthly shipments.',
    `registration_no` = '201006007890 (901234-T)',
    `tax_number` = 'W10-1808-31000202',
    `website_url` = 'https://cgoods.com',
    `final_inspection_required` = true,
    `coa_required_by_customer` = true
WHERE `partner_code` = 'CUST002';

UPDATE `business_partners` SET
    `customer_type` = 'OEM Customer',
    `priority_level` = 'Critical',
    `preferred_customer` = true,
    `delivery_requirement` = 'Cleanroom packed, lot segregated, temperature logged in transit.',
    `customer_remarks` = 'Medical device customer — every requirement applies.',
    `registration_no` = '201504002345 (1123456-W)',
    `tax_number` = 'W10-1808-31000203',
    `website_url` = 'https://meddevices.com',
    -- Medical: everything.
    `final_inspection_required` = true,
    `coa_required_by_customer` = true,
    `coc_required_by_customer` = true,
    `customer_specific_inspection` = true,
    `inspection_report_required` = true,
    `sample_approval_required` = true,
    `ppap_required` = true,
    `traceability_required` = true
WHERE `partner_code` = 'CUST003';

-- ── Addresses ───────────────────────────────────────────────────────────────
-- The old single `address` column packed street, city and state into one string,
-- so the migration put the lot in line1. Split it into real fields.
UPDATE `partner_addresses` a JOIN `business_partners` p ON p.`partner_id` = a.`partner_id`
SET a.`line1` = 'Lot 12, Shah Alam Industrial Park', a.`city` = 'Shah Alam',
    a.`state` = 'Selangor', a.`postcode` = '40200', a.`country` = 'Malaysia'
WHERE p.`partner_code` = 'SUP001' AND a.`sort_order` = 0;

UPDATE `partner_addresses` a JOIN `business_partners` p ON p.`partner_id` = a.`partner_id`
SET a.`line1` = '88 Steel Road', a.`city` = 'Klang',
    a.`state` = 'Selangor', a.`postcode` = '41200', a.`country` = 'Malaysia'
WHERE p.`partner_code` = 'SUP002' AND a.`sort_order` = 0;

UPDATE `partner_addresses` a JOIN `business_partners` p ON p.`partner_id` = a.`partner_id`
SET a.`line1` = '5 Polymer Lane', a.`city` = 'Prai',
    a.`state` = 'Penang', a.`postcode` = '13600', a.`country` = 'Malaysia'
WHERE p.`partner_code` = 'SUP003' AND a.`sort_order` = 0;

UPDATE `partner_addresses` a JOIN `business_partners` p ON p.`partner_id` = a.`partner_id`
SET a.`line1` = 'Persiaran Kuala Selangor', a.`city` = 'Shah Alam',
    a.`state` = 'Selangor', a.`postcode` = '40460', a.`country` = 'Malaysia'
WHERE p.`partner_code` = 'CUST001' AND a.`sort_order` = 0;

UPDATE `partner_addresses` a JOIN `business_partners` p ON p.`partner_id` = a.`partner_id`
SET a.`line1` = 'Jalan Industri 3', a.`city` = 'Puchong',
    a.`state` = 'Selangor', a.`postcode` = '47100', a.`country` = 'Malaysia'
WHERE p.`partner_code` = 'CUST002' AND a.`sort_order` = 0;

UPDATE `partner_addresses` a JOIN `business_partners` p ON p.`partner_id` = a.`partner_id`
SET a.`line1` = 'Tampoi Industrial Area', a.`city` = 'Johor Bahru',
    a.`state` = 'Johor', a.`postcode` = '81200', a.`country` = 'Malaysia'
WHERE p.`partner_code` = 'CUST003' AND a.`sort_order` = 0;

-- A delivery address for the two partners whose goods do not go to the
-- registered office. Guarded so re-running does not duplicate it.
INSERT INTO `partner_addresses`
    (`partner_id`, `address_type`, `line1`, `city`, `state`, `postcode`, `country`, `sort_order`)
SELECT p.`partner_id`, 'Delivery', 'Gate 3, Goods Inwards', 'Shah Alam', 'Selangor', '40460', 'Malaysia', 1
FROM `business_partners` p
WHERE p.`partner_code` = 'CUST001'
  AND NOT EXISTS (SELECT 1 FROM `partner_addresses` x
                  WHERE x.`partner_id` = p.`partner_id` AND x.`address_type` = 'Delivery');

INSERT INTO `partner_addresses`
    (`partner_id`, `address_type`, `line1`, `city`, `state`, `postcode`, `country`, `sort_order`)
SELECT p.`partner_id`, 'Warehouse', 'Warehouse B, Jalan Perusahaan', 'Prai', 'Penang', '13600', 'Malaysia', 1
FROM `business_partners` p
WHERE p.`partner_code` = 'SUP003'
  AND NOT EXISTS (SELECT 1 FROM `partner_addresses` x
                  WHERE x.`partner_id` = p.`partner_id` AND x.`address_type` = 'Warehouse');

-- ── Contacts ────────────────────────────────────────────────────────────────
-- The old column held only a name, so department, position and mobile were
-- empty on every row.
UPDATE `partner_contacts` c JOIN `business_partners` p ON p.`partner_id` = c.`partner_id`
SET c.`department` = 'Sales', c.`position` = 'Account Manager',
    c.`mobile_phone` = '+60 12-345 6781', c.`remarks` = 'Day-to-day orders and pricing.'
WHERE p.`partner_code` = 'SUP001' AND c.`sort_order` = 0;

UPDATE `partner_contacts` c JOIN `business_partners` p ON p.`partner_id` = c.`partner_id`
SET c.`department` = 'Sales', c.`position` = 'Sales Executive',
    c.`mobile_phone` = '+60 12-345 6782', c.`remarks` = 'Confirms mill certificates.'
WHERE p.`partner_code` = 'SUP002' AND c.`sort_order` = 0;

UPDATE `partner_contacts` c JOIN `business_partners` p ON p.`partner_id` = c.`partner_id`
SET c.`department` = 'Customer Service', c.`position` = 'Service Lead',
    c.`mobile_phone` = '+60 12-345 6783', c.`remarks` = 'Escalation point for late deliveries.'
WHERE p.`partner_code` = 'SUP003' AND c.`sort_order` = 0;

UPDATE `partner_contacts` c JOIN `business_partners` p ON p.`partner_id` = c.`partner_id`
SET c.`department` = 'Purchasing', c.`position` = 'Purchasing Manager',
    c.`mobile_phone` = '+60 12-345 6784', c.`remarks` = 'Raises the purchase orders.'
WHERE p.`partner_code` = 'CUST001' AND c.`sort_order` = 0;

UPDATE `partner_contacts` c JOIN `business_partners` p ON p.`partner_id` = c.`partner_id`
SET c.`department` = 'Procurement', c.`position` = 'Procurement Executive',
    c.`mobile_phone` = '+60 12-345 6785', c.`remarks` = 'Monthly consolidated orders.'
WHERE p.`partner_code` = 'CUST002' AND c.`sort_order` = 0;

UPDATE `partner_contacts` c JOIN `business_partners` p ON p.`partner_id` = c.`partner_id`
SET c.`department` = 'Supply Chain', c.`position` = 'Supply Chain Manager',
    c.`mobile_phone` = '+60 12-345 6786', c.`remarks` = 'Signs off PPAP submissions.'
WHERE p.`partner_code` = 'CUST003' AND c.`sort_order` = 0;

-- A quality contact for the two partners with the heaviest requirements, so the
-- contact table is not single-row everywhere. Not a notification recipient — the
-- primary contact already is.
INSERT INTO `partner_contacts`
    (`partner_id`, `contact_name`, `department`, `position`, `email`, `office_phone`,
     `mobile_phone`, `notification_recipient`, `remarks`, `status`, `sort_order`)
SELECT p.`partner_id`, 'Lim Wei Sheng', 'Quality', 'QA Engineer', 'qa@globalchem.com',
       '+60 3-1234 5679', '+60 12-987 6541', false, 'Handles COA queries and deviations.', 'Active', 1
FROM `business_partners` p
WHERE p.`partner_code` = 'SUP001'
  AND NOT EXISTS (SELECT 1 FROM `partner_contacts` x
                  WHERE x.`partner_id` = p.`partner_id` AND x.`sort_order` = 1);

INSERT INTO `partner_contacts`
    (`partner_id`, `contact_name`, `department`, `position`, `email`, `office_phone`,
     `mobile_phone`, `notification_recipient`, `remarks`, `status`, `sort_order`)
SELECT p.`partner_id`, 'Siti Rahmah', 'Quality', 'Quality Manager', 'quality@meddevices.com',
       '+60 7-3344 5567', '+60 12-987 6542', true, 'Approves samples and inspection reports.', 'Active', 1
FROM `business_partners` p
WHERE p.`partner_code` = 'CUST003'
  AND NOT EXISTS (SELECT 1 FROM `partner_contacts` x
                  WHERE x.`partner_id` = p.`partner_id` AND x.`sort_order` = 1);

-- ── Delivery information ────────────────────────────────────────────────────
-- Inbound for suppliers, outbound for customers. Guarded on partner + type.
INSERT INTO `partner_deliveries`
    (`partner_id`, `logistic_type`, `location`, `operating_window`, `lead_time_days`,
     `incoterm`, `delivery_method`, `transport_mode`, `preferred_carrier`,
     `delivery_frequency`, `status`, `sort_order`)
SELECT p.`partner_id`, d.lt, d.loc, d.win, d.ltd, d.inc, d.meth, d.mode, d.carrier, d.freq, 'Active', 0
FROM `business_partners` p
JOIN (
    SELECT 'SUP001' code, 'Inbound' lt, 'Lot 12, Shah Alam Industrial Park' loc,
           'Mon-Fri 0800-1700' win, 14 ltd, 'DDP' inc, 'Delivered' meth, 'Road' mode,
           'Kontena Nasional' carrier, 'Weekly' freq
    UNION ALL SELECT 'SUP002', 'Inbound', '88 Steel Road, Klang',
           'Mon-Sat 0800-1800', 21, 'DAP', 'Delivered', 'Road', 'Tiong Nam', 'Fortnightly'
    UNION ALL SELECT 'SUP003', 'Inbound', 'Warehouse B, Jalan Perusahaan, Prai',
           'Mon-Fri 0900-1700', 10, 'EXW', 'Collected', 'Road', 'Own fleet', 'Weekly'
    UNION ALL SELECT 'CUST001', 'Outbound', 'Gate 3, Goods Inwards, Shah Alam',
           'Mon-Fri 0700-1600', 3, 'DAP', 'Delivered', 'Road', 'Own fleet', 'Daily'
    UNION ALL SELECT 'CUST002', 'Outbound', 'Jalan Industri 3, Puchong',
           'Mon-Thu 0900-1700', 5, 'DAP', 'Delivered', 'Road', 'GDex', 'Monthly'
    UNION ALL SELECT 'CUST003', 'Outbound', 'Tampoi Industrial Area, Johor Bahru',
           'Mon-Fri 0800-1700', 4, 'DDP', 'Courier', 'Road', 'DHL', 'Weekly'
) d ON d.code = p.`partner_code`
WHERE NOT EXISTS (SELECT 1 FROM `partner_deliveries` x
                  WHERE x.`partner_id` = p.`partner_id` AND x.`logistic_type` = d.lt);

-- ── Mirror the primary rows up ──────────────────────────────────────────────
-- The partner lists still read `primary_contact`, `phone`, `email`, `address`
-- and `country` from the partner row. The service keeps these in step on every
-- save; this does the same for the rows the backfill just wrote, so the Country
-- column is not left empty until someone happens to re-save each partner.
UPDATE `business_partners` p
JOIN `partner_contacts` c ON c.`partner_id` = p.`partner_id` AND c.`sort_order` = 0
SET p.`primary_contact` = c.`contact_name`,
    p.`phone` = COALESCE(c.`office_phone`, c.`mobile_phone`),
    p.`email` = c.`email`;

UPDATE `business_partners` p
JOIN `partner_addresses` a ON a.`partner_id` = p.`partner_id` AND a.`sort_order` = 0
SET p.`address` = CONCAT_WS(', ', a.`line1`, a.`city`),
    p.`country` = a.`country`;
