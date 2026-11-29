-- CreateTable
CREATE TABLE `industry_reports` (
    `id` CHAR(26) NOT NULL,
    `year` INTEGER NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `summary` TEXT NOT NULL,
    `data` JSON NOT NULL,
    `min_group_size` INTEGER NOT NULL DEFAULT 5,
    `generated_at` DATETIME(3) NULL,
    `published_at` DATETIME(3) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `industry_reports_year_key`(`year`),
    INDEX `industry_reports_status_year_idx`(`status`, `year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
