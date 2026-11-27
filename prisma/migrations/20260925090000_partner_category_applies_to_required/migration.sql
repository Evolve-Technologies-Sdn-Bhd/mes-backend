-- `partner_categories.applies_to` becomes compulsory.
--
-- It used to allow NULL, meaning "applies to any class". That is what made
-- category dropdowns ambiguous — a category with no class had to be offered
-- everywhere. Every category now names exactly one class.
--
-- The existing NULL rows have to go somewhere before the column can be made
-- NOT NULL. There is no faithful single class for "applies to anything", so
-- rather than invent one:
--   * a NULL row nothing references is dropped — it only existed to express a
--     concept that no longer exists, and nothing points at it;
--   * a NULL row something DOES reference is kept and parked on Supplier,
--     because deleting it would break those references. None exist today; this
--     is here so the migration cannot fail on a database where one does.

-- 1. Remove unreferenced NULL categories.
DELETE FROM `partner_categories`
WHERE `applies_to` IS NULL
  AND `category_id` NOT IN (SELECT DISTINCT `category_id` FROM `business_partners` WHERE `category_id` IS NOT NULL)
  AND `category_id` NOT IN (SELECT DISTINCT `category_id` FROM `partner_classes` WHERE `category_id` IS NOT NULL);

-- 2. Anything still NULL is in use, so give it a class instead of dropping it.
UPDATE `partner_categories` SET `applies_to` = 'Supplier' WHERE `applies_to` IS NULL;

-- 3. Now the column can require a value.
ALTER TABLE `partner_categories`
    MODIFY COLUMN `applies_to` ENUM('Supplier', 'Customer', 'Subcontractor', 'Service Provider', 'Manufacturer') NOT NULL;
