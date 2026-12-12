-- Keep unpublished copy out of normal event queries and preserve the revision counter on discard.
CREATE TABLE `event_editorial_drafts` (
  `event_id` CHAR(26) NOT NULL,
  `base_version` INTEGER NULL,
  `draft_version` INTEGER NOT NULL,
  `fields` JSON NULL,
  `updated_by` CHAR(26) NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`event_id`),
  CONSTRAINT `event_editorial_drafts_event_id_fkey` FOREIGN KEY (`event_id`)
    REFERENCES `events` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
