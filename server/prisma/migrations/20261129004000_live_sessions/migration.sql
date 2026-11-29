-- AlterTable
ALTER TABLE `lessons` ADD COLUMN `live_session_id` CHAR(26) NULL;

-- CreateTable
CREATE TABLE `live_sessions` (
    `id` CHAR(26) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `host_user_id` CHAR(26) NOT NULL,
    `assistant_ids` JSON NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL,
    `scope_id` VARCHAR(26) NOT NULL,
    `course_id` CHAR(26) NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
    `allow_bullet_comments` BOOLEAN NOT NULL DEFAULT true,
    `invite_only_mic` BOOLEAN NOT NULL DEFAULT true,
    `replay_download` BOOLEAN NOT NULL DEFAULT false,
    `replay_lesson_id` CHAR(26) NULL,
    `replay_video_id` VARCHAR(200) NULL,
    `presentation` JSON NOT NULL,
    `quizzes` JSON NOT NULL,
    `started_at` DATETIME(3) NULL,
    `ended_at` DATETIME(3) NULL,
    `created_by` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `live_sessions_status_start_at_idx`(`status`, `start_at`),
    INDEX `live_sessions_scope_type_scope_id_idx`(`scope_type`, `scope_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `live_attendance` (
    `id` CHAR(26) NOT NULL,
    `session_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `joined_at` DATETIME(3) NOT NULL,
    `last_seen_at` DATETIME(3) NOT NULL,
    `left_at` DATETIME(3) NULL,
    `present_seconds` INTEGER NOT NULL DEFAULT 0,
    `checked_in` BOOLEAN NOT NULL DEFAULT false,
    `follow_along_completion` DOUBLE NULL,
    `quiz_results` JSON NOT NULL,
    `mic_status` VARCHAR(16) NOT NULL DEFAULT 'OFF',
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `live_attendance_user_id_idx`(`user_id`),
    UNIQUE INDEX `live_attendance_session_id_user_id_key`(`session_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `live_messages` (
    `id` CHAR(26) NOT NULL,
    `session_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NULL,
    `text` VARCHAR(1000) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING_REVIEW',
    `safety` JSON NOT NULL,
    `reviewed_by` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `live_messages_session_id_status_created_at_idx`(`session_id`, `status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `live_attendance` ADD CONSTRAINT `live_attendance_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `live_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `live_messages` ADD CONSTRAINT `live_messages_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `live_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

