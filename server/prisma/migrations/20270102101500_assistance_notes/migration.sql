CREATE TABLE `assistance_notes` (
  `admin_id` CHAR(26) NOT NULL,
  `scene` VARCHAR(24) NOT NULL,
  `subject_id` CHAR(26) NOT NULL,
  `batch_id` CHAR(36) NOT NULL,
  `source` CHAR(64) NOT NULL,
  `body` TEXT NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`admin_id`, `scene`, `subject_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
