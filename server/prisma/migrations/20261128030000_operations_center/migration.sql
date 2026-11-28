ALTER TABLE `ops_digest_settings`
  ADD COLUMN `quiet_start` VARCHAR(5) NOT NULL DEFAULT '22:00',
  ADD COLUMN `quiet_end` VARCHAR(5) NOT NULL DEFAULT '08:00';

CREATE TABLE `ops_reply_templates` (
  `id` CHAR(26) NOT NULL, `name` VARCHAR(80) NOT NULL, `source` VARCHAR(30) NOT NULL,
  `body` VARCHAR(200) NOT NULL, `enabled` BOOLEAN NOT NULL DEFAULT true,
  `version` INTEGER NOT NULL DEFAULT 1, `updated_by` CHAR(26) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`), INDEX `ops_reply_templates_source_enabled_idx` (`source`, `enabled`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `ops_digest_preferences` (
  `admin_id` CHAR(26) NOT NULL, `subscribed` BOOLEAN NOT NULL DEFAULT true,
  `quiet_start` VARCHAR(5) NOT NULL DEFAULT '22:00', `quiet_end` VARCHAR(5) NOT NULL DEFAULT '08:00',
  `version` INTEGER NOT NULL DEFAULT 1, `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`admin_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `ops_digest_deliveries` (
  `id` CHAR(26) NOT NULL, `day` VARCHAR(10) NOT NULL, `channel` VARCHAR(10) NOT NULL,
  `recipient_admin_id` CHAR(26) NOT NULL, `settings_version` INTEGER NOT NULL,
  `summary` JSON NOT NULL, `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  `provider` VARCHAR(20) NOT NULL DEFAULT 'MOCK', `provider_message_id` VARCHAR(100) NULL,
  `error` VARCHAR(100) NULL, `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `sent_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`), UNIQUE INDEX `ops_digest_deliveries_day_recipient_admin_id_key` (`day`, `recipient_admin_id`),
  INDEX `ops_digest_deliveries_status_created_at_idx` (`status`, `created_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
