-- Shift & Calendar (A2) and Skills/Certifications (A3 competency) are not used
-- in this system; drop their tables. `users.employee_no` is kept — it's a plain
-- attribute of the employee record, independent of those modules.
DROP TABLE IF EXISTS `working_calendar`;
DROP TABLE IF EXISTS `shifts`;
DROP TABLE IF EXISTS `employee_skills`;
DROP TABLE IF EXISTS `certifications`;
