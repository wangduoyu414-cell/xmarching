-- AlterTable
ALTER TABLE `team_members` ADD COLUMN `graduated_by` CHAR(26) NULL,
    ADD COLUMN `pre_graduation_rejoin` BOOLEAN NULL,
    ADD COLUMN `pre_graduation_role` VARCHAR(30) NULL,
    ADD COLUMN `pre_graduation_to_year` INTEGER NULL;

-- CreateTable
CREATE TABLE `alumni_preferences` (
    `user_id` CHAR(26) NOT NULL,
    `opportunity_digest` BOOLEAN NOT NULL DEFAULT false,
    `last_digest_week` CHAR(10) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `alumni_preferences_opportunity_digest_last_digest_week_idx`(`opportunity_digest`, `last_digest_week`),
    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

