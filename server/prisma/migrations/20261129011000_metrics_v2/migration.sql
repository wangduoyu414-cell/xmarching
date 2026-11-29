-- AlterTable
ALTER TABLE `ops_tasks` ADD COLUMN `closed_at` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `moderation_cases_created_at_idx` ON `moderation_cases`(`created_at`);

-- CreateIndex
CREATE INDEX `community_reports_created_at_idx` ON `community_reports`(`created_at`);

-- CreateIndex
CREATE INDEX `community_sanctions_created_at_idx` ON `community_sanctions`(`created_at`);

-- CreateIndex
CREATE INDEX `community_appeals_created_at_idx` ON `community_appeals`(`created_at`);

-- CreateIndex
CREATE INDEX `ops_tasks_closed_at_idx` ON `ops_tasks`(`closed_at`);

-- CreateIndex
CREATE INDEX `ops_tasks_created_at_idx` ON `ops_tasks`(`created_at`);

-- Legacy closed tasks have no separate completion timestamp; retain their last modification as an estimate.
UPDATE `ops_tasks` SET `closed_at`=`updated_at` WHERE `status` IN ('DONE','DISMISSED');
