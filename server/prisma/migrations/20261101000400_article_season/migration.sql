ALTER TABLE `articles` ADD COLUMN `season_id` CHAR(26) NULL;
CREATE INDEX `articles_season_id_status_published_at_idx` ON `articles` (`season_id`, `status`, `published_at`);
