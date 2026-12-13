CREATE TABLE `article_versions` (
  `id` CHAR(26) NOT NULL,
  `article_id` CHAR(26) NOT NULL,
  `version` INTEGER NOT NULL,
  `draft_version` INTEGER NOT NULL,
  `action` VARCHAR(40) NOT NULL,
  `snapshot` JSON NOT NULL,
  `created_by` CHAR(26) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `article_versions_article_id_version_draft_version_key` (`article_id`, `version`, `draft_version`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `editorial_reviews` (
  `kind` VARCHAR(12) NOT NULL,
  `resource_id` VARCHAR(40) NOT NULL,
  `locale` VARCHAR(20) NOT NULL,
  `digest` CHAR(64) NOT NULL,
  `approved` BOOLEAN NOT NULL,
  `note` VARCHAR(200) NULL,
  `reviewed_by` CHAR(26) NOT NULL,
  `reviewed_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`kind`, `resource_id`, `locale`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
