CREATE TABLE `customer_service_cursors` (
  `kf_id` VARCHAR(64) NOT NULL, `cursor` VARCHAR(64) NULL,
  `token_cipher` TEXT NULL, `token_expires_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`kf_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `customer_service_events` (
  `id` CHAR(26) NOT NULL, `vendor_event_id` VARCHAR(128) NOT NULL,
  `service_id` CHAR(26) NOT NULL, `kf_id` VARCHAR(64) NOT NULL,
  `customer_cipher` TEXT NOT NULL, `scene` VARCHAR(20) NOT NULL,
  `target_id` CHAR(26) NULL, `lang` VARCHAR(35) NOT NULL,
  `status` VARCHAR(20) NOT NULL, `error_code` VARCHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `expires_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`), UNIQUE INDEX `customer_service_events_vendor_event_id_key` (`vendor_event_id`),
  INDEX `customer_service_events_created_at_idx` (`created_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
