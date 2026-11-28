-- CreateTable
CREATE TABLE `clinic_sessions` (
    `id` CHAR(26) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `mode` VARCHAR(10) NOT NULL DEFAULT 'ASYNC',
    `expert_person_ids` JSON NOT NULL,
    `audience` VARCHAR(30) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `clinic_sessions_status_date_idx`(`status`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clinic_submissions` (
    `id` CHAR(26) NOT NULL,
    `session_id` CHAR(26) NOT NULL,
    `work_id` CHAR(26) NOT NULL,
    `show_id` CHAR(26) NULL,
    `team_id` CHAR(26) NOT NULL,
    `submitted_by` CHAR(26) NOT NULL,
    `questions` TEXT NOT NULL,
    `anchors` JSON NOT NULL,
    `ai_draft` JSON NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'TEAM',
    `published_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `clinic_submissions_show_id_status_visibility_idx`(`show_id`, `status`, `visibility`),
    INDEX `clinic_submissions_team_id_status_idx`(`team_id`, `status`),
    INDEX `clinic_submissions_submitted_by_idx`(`submitted_by`),
    UNIQUE INDEX `clinic_submissions_session_id_work_id_key`(`session_id`, `work_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `comments_clinic_session_id_target_id_status_idx` ON `comments`(`clinic_session_id`, `target_id`, `status`);

-- AddForeignKey
ALTER TABLE `clinic_submissions` ADD CONSTRAINT `clinic_submissions_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `clinic_sessions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
