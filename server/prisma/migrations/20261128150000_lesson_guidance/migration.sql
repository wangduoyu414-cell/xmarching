-- AlterTable
ALTER TABLE `lessons` ADD COLUMN `mistakes` JSON NULL,
    ADD COLUMN `tips` JSON NULL;
UPDATE `lessons` SET `mistakes` = JSON_ARRAY(), `tips` = JSON_ARRAY();
ALTER TABLE `lessons` MODIFY COLUMN `mistakes` JSON NOT NULL,
    MODIFY COLUMN `tips` JSON NOT NULL;
