CREATE TABLE `website_entries` (
  `locale` VARCHAR(10) NOT NULL,
  `slot` VARCHAR(160) NOT NULL,
  `version` INTEGER NOT NULL DEFAULT 0,
  `draft` JSON NULL,
  `live` JSON NULL,
  `updated_by` CHAR(26) NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`locale`, `slot`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE TABLE `website_revisions` (
  `id` CHAR(26) NOT NULL,
  `locale` VARCHAR(10) NOT NULL,
  `slot` VARCHAR(160) NOT NULL,
  `version` INTEGER NOT NULL,
  `snapshot` JSON NOT NULL,
  `published_by` CHAR(26) NOT NULL,
  `published_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `website_revisions_locale_slot_version_key` (`locale`, `slot`, `version`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
