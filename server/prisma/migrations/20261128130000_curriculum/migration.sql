-- AlterTable
ALTER TABLE `courses` ADD COLUMN `avatar_id` VARCHAR(64) NULL,
    ADD COLUMN `learn_access` VARCHAR(10) NULL,
    ADD COLUMN `learning_system` VARCHAR(100) NOT NULL DEFAULT '',
    ADD COLUMN `price_ref` VARCHAR(64) NULL,
    ADD COLUMN `skill_node_ids` JSON NOT NULL;

-- AlterTable
ALTER TABLE `lessons` ADD COLUMN `duration_sec` INTEGER NULL,
    ADD COLUMN `kind` VARCHAR(16) NOT NULL DEFAULT 'VIDEO',
    ADD COLUMN `stage_id` CHAR(26) NULL,
    ADD COLUMN `timeline_id` CHAR(26) NULL;

-- CreateTable
CREATE TABLE `course_stages` (
    `id` CHAR(26) NOT NULL,
    `course_id` CHAR(26) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `unlock_rule` VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `course_stages_course_id_sort_idx`(`course_id`, `sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lesson_timelines` (
    `id` CHAR(26) NOT NULL,
    `lesson_id` CHAR(26) NOT NULL,
    `format` VARCHAR(24) NOT NULL,
    `cues` JSON NOT NULL,
    `data` JSON NULL,
    `duration_sec` INTEGER NOT NULL,
    `checksum` CHAR(64) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `lesson_timelines_lesson_id_key`(`lesson_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `skill_nodes` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(200) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `level` VARCHAR(2) NOT NULL,
    `section_code` VARCHAR(30) NOT NULL,
    `prerequisites` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `skill_nodes_code_key`(`code`),
    INDEX `skill_nodes_section_code_level_idx`(`section_code`, `level`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `skill_progress` (
    `user_id` CHAR(26) NOT NULL,
    `skill_code` VARCHAR(200) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `evidence` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`, `skill_code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stage_unlocks` (
    `user_id` CHAR(26) NOT NULL,
    `stage_id` CHAR(26) NOT NULL,
    `granted_by` CHAR(26) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `stage_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `lessons_stage_id_idx` ON `lessons`(`stage_id`);

