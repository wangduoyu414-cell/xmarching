CREATE TABLE `assistance_receipts` (
  `batch_id` CHAR(36) NOT NULL,
  `digest` CHAR(64) NOT NULL,
  `saved` JSON NOT NULL,
  `skipped` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`batch_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
