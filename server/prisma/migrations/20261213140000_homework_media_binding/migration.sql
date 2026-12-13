-- Existing uploads stay unbound. Historical submissions keep their existing file references.
ALTER TABLE `files` ADD COLUMN `homework_id` CHAR(26) NULL;
