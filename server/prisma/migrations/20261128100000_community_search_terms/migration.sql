-- CreateTable
CREATE TABLE `community_terms` (
    `id` CHAR(26) NOT NULL,
    `term` VARCHAR(200) NOT NULL,
    `synonyms` JSON NOT NULL,
    `broader` JSON NOT NULL,
    `narrower` JSON NOT NULL,
    `domain` VARCHAR(16) NOT NULL,
    `glossary_term_id` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `community_terms_term_key`(`term`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
