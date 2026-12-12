-- Leave existing public scores, inquiry eligibility and first publication times in place.
CREATE TABLE `result_drafts` (
  `event_id` CHAR(26) NOT NULL,
  `items` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  `updated_by` CHAR(26) NOT NULL,
  PRIMARY KEY (`event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `result_corrections` (
  `id` CHAR(26) NOT NULL,
  `event_id` CHAR(26) NOT NULL,
  `published_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reason` VARCHAR(400) NOT NULL,
  INDEX `result_corrections_event_id_published_at_idx` (`event_id`, `published_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
