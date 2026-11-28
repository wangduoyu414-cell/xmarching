-- CreateTable
CREATE TABLE `check_ins` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `date` CHAR(10) NOT NULL,
    `scope_key` VARCHAR(80) NOT NULL,
    `team_id` CHAR(26) NULL,
    `section_code` VARCHAR(64) NULL,
    `camp_id` VARCHAR(64) NULL,
    `lesson_id` CHAR(26) NULL,
    `challenge_id` CHAR(26) NULL,
    `method` VARCHAR(20) NOT NULL,
    `completion` DOUBLE NOT NULL,
    `proof` VARCHAR(30) NOT NULL,
    `stamp_codes` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `check_ins_team_id_date_idx`(`team_id`, `date`),
    INDEX `check_ins_camp_id_date_idx`(`camp_id`, `date`),
    UNIQUE INDEX `check_ins_user_id_date_scope_key_key`(`user_id`, `date`, `scope_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stamp_defs` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `art_file_id` CHAR(26) NULL,
    `check_in_days` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `stamp_defs_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stamp_awards` (
    `user_id` CHAR(26) NOT NULL,
    `stamp_code` VARCHAR(64) NOT NULL,
    `awarded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `stamp_code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `leave_requests` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `from_date` CHAR(10) NOT NULL,
    `to_date` CHAR(10) NOT NULL,
    `reason` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `approved_by` CHAR(26) NULL,
    `reviewer_type` VARCHAR(10) NULL,
    `review_reason` VARCHAR(500) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `leave_requests_team_id_status_from_date_to_date_idx`(`team_id`, `status`, `from_date`, `to_date`),
    INDEX `leave_requests_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
