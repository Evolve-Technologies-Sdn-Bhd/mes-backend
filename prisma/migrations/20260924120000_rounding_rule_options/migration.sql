-- Rounding rules renamed to the set the business actually uses:
--   Nearest, Round Up, Round Down, Ceiling, Floor, Whole Number, No Rounding
--
-- The old set came from the Java/SQL naming (Half Up / Half Even / Truncate).
-- Existing rows are remapped rather than reset, so nothing loses its setting.
-- Ceiling and Floor keep their names and are left alone.

-- All three "half" variants round to the nearest value; the tie-breaking
-- distinction between them was never exposed in the form.
UPDATE `units_of_measure` SET `rounding_rule` = 'Nearest'
WHERE `rounding_rule` IN ('Half Up', 'Half Down', 'Half Even');

-- Truncate drops the fraction, which is this list's "Round Down".
UPDATE `units_of_measure` SET `rounding_rule` = 'Round Down'
WHERE `rounding_rule` = 'Truncate';

-- Anything left over predates this list entirely; park it on the safe default
-- rather than leaving a value the dropdown cannot show.
UPDATE `units_of_measure` SET `rounding_rule` = 'Nearest'
WHERE `rounding_rule` NOT IN
    ('Nearest', 'Round Up', 'Round Down', 'Ceiling', 'Floor', 'Whole Number', 'No Rounding');

ALTER TABLE `units_of_measure`
    MODIFY COLUMN `rounding_rule` VARCHAR(30) NOT NULL DEFAULT 'Nearest';
