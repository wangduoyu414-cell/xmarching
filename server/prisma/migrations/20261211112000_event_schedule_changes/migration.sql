CREATE TABLE `event_schedule_changes` (
  `id` CHAR(26) NOT NULL,
  `event_id` CHAR(26) NOT NULL,
  `item_id` CHAR(26) NOT NULL,
  `version` INTEGER NOT NULL,
  `timezone` VARCHAR(40) NOT NULL,
  `before` JSON NULL,
  `after` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `event_schedule_changes_event_id_version_key` (`event_id`, `version`),
  INDEX `event_schedule_changes_item_id_version_idx` (`item_id`, `version`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `event_schedule_receipts` (
  `change_id` CHAR(26) NOT NULL,
  `registration_id` CHAR(26) NOT NULL,
  `user_id` CHAR(26) NOT NULL,
  `team_id` CHAR(26) NULL,
  `notified_at` DATETIME(3) NULL,
  `acknowledged_at` DATETIME(3) NULL,
  `superseded_at` DATETIME(3) NULL,
  INDEX `event_schedule_receipts_registration_id_user_id_idx` (`registration_id`, `user_id`),
  PRIMARY KEY (`change_id`, `registration_id`),
  CONSTRAINT `event_schedule_receipts_change_id_fkey` FOREIGN KEY (`change_id`)
    REFERENCES `event_schedule_changes` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
