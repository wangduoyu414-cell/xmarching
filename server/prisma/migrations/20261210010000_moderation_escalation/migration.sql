-- Record moderator escalations (ESCALATE) explicitly instead of inferring them from `reason`.
-- Only ESCALATE leaves a case OPEN with a reason: decided outcomes set status=DECIDED in the
-- same update, account deletion sets status=SUPERSEDED, and the remaining OPEN updates do not
-- touch `reason`. Backfill kept that way, with escalated_by left NULL (no actor was recorded).
ALTER TABLE `moderation_cases` ADD COLUMN `escalated_at` DATETIME(3) NULL, ADD COLUMN `escalated_by` CHAR(26) NULL;
UPDATE `moderation_cases` SET `escalated_at` = `updated_at` WHERE `status` = 'OPEN' AND `reason` IS NOT NULL;
