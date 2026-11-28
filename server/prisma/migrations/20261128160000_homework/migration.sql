-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `homework` (
    `id` CHAR(26) NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL,
    `scope_id` CHAR(26) NOT NULL,
    `section_code` VARCHAR(64) NULL,
    `lesson_id` CHAR(26) NULL,
    `title` VARCHAR(200) NOT NULL,
    `instructions` TEXT NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `due_at` DATETIME(3) NOT NULL,
    `created_by` CHAR(26) NOT NULL,
    `creator_type` VARCHAR(10) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `reminded_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `homework_scope_type_scope_id_status_due_at_idx`(`scope_type`, `scope_id`, `status`, `due_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `homework_submissions` (
    `id` CHAR(26) NOT NULL,
    `homework_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `file_id` CHAR(26) NULL,
    `check_in_id` CHAR(26) NULL,
    `note` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `grade` DOUBLE NULL,
    `feedback` TEXT NULL,
    `graded_by` CHAR(26) NULL,
    `media_status` VARCHAR(20) NOT NULL DEFAULT 'NONE',
    `vod_provider` VARCHAR(20) NULL,
    `vod_job_id` VARCHAR(64) NULL,
    `video_id` VARCHAR(64) NULL,
    `duration_sec` DOUBLE NULL,
    `retain_until` DATETIME(3) NOT NULL,
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `homework_submissions_file_id_key`(`file_id`),
    INDEX `homework_submissions_user_id_submitted_at_idx`(`user_id`, `submitted_at`),
    INDEX `homework_submissions_retain_until_idx`(`retain_until`),
    UNIQUE INDEX `homework_submissions_homework_id_user_id_key`(`homework_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `comments` (
    `id` CHAR(26) NOT NULL,
    `target_type` VARCHAR(30) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `parent_id` CHAR(26) NULL,
    `author_user_id` CHAR(26) NULL,
    `author_admin_id` CHAR(26) NULL,
    `persona_snapshot` JSON NOT NULL,
    `body` TEXT NOT NULL,
    `anchor` JSON NULL,
    `skill_tags` JSON NOT NULL,
    `audio_file_id` CHAR(26) NULL,
    `visibility` VARCHAR(20) NOT NULL,
    `clinic_session_id` CHAR(26) NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'PUBLISHED',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `comments_audio_file_id_key`(`audio_file_id`),
    INDEX `comments_target_type_target_id_status_created_at_idx`(`target_type`, `target_id`, `status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- Existing customized upload limits are preserved.
UPDATE site_settings SET value=JSON_INSERT(value,'$.HOMEWORK_MEDIA',JSON_OBJECT('mime',JSON_ARRAY('video/mp4','video/webm','audio/mpeg','audio/mp4','audio/webm','audio/wav'),'maxBytes',209715200,'bucket','PRIVATE')), version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.HOMEWORK_MEDIA')=0;
UPDATE site_settings SET value=JSON_INSERT(value,'$.HOMEWORK_FEEDBACK',JSON_OBJECT('mime',JSON_ARRAY('audio/mpeg','audio/mp4','audio/webm','audio/wav'),'maxBytes',20971520,'bucket','PRIVATE')), version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.HOMEWORK_FEEDBACK')=0;
