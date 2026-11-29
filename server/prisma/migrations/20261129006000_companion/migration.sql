-- CreateTable
CREATE TABLE `companion_sessions` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `lesson_id` CHAR(26) NULL,
    `mode` VARCHAR(20) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `expires_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `companion_sessions_user_id_updated_at_idx`(`user_id`, `updated_at`),
    INDEX `companion_sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `companion_turns` (
    `id` CHAR(26) NOT NULL,
    `session_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `request_key` VARCHAR(36) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `question` TEXT NOT NULL,
    `answer` TEXT NOT NULL,
    `citations` JSON NOT NULL,
    `provider` VARCHAR(30) NOT NULL DEFAULT 'MOCK',
    `status` VARCHAR(30) NOT NULL DEFAULT 'GENERATING',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `companion_turns_session_id_created_at_idx`(`session_id`, `created_at`),
    INDEX `companion_turns_user_id_created_at_idx`(`user_id`, `created_at`),
    UNIQUE INDEX `companion_turns_user_id_request_key_key`(`user_id`, `request_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `companion_handoffs` (
    `id` CHAR(26) NOT NULL,
    `session_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `teacher_user_id` CHAR(26) NULL,
    `reason` TEXT NOT NULL,
    `reply` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `companion_handoffs_session_id_key`(`session_id`),
    INDEX `companion_handoffs_teacher_user_id_status_idx`(`teacher_user_id`, `status`),
    INDEX `companion_handoffs_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `knowledge_cards` (
    `id` CHAR(26) NOT NULL,
    `slug` VARCHAR(200) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `summary` TEXT NOT NULL,
    `key_points` JSON NOT NULL,
    `mistakes` JSON NOT NULL,
    `demo_anchors` JSON NOT NULL,
    `source_post_ids` JSON NOT NULL,
    `author_person_ids` JSON NOT NULL,
    `skill_tags` JSON NOT NULL,
    `gear_ids` JSON NOT NULL,
    `course_ids` JSON NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `expert_checked_by` CHAR(26) NULL,
    `last_checked_at` DATETIME(3) NULL,
    `next_review_at` DATETIME(3) NULL,
    `created_by` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `knowledge_cards_slug_key`(`slug`),
    INDEX `knowledge_cards_status_next_review_at_idx`(`status`, `next_review_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
