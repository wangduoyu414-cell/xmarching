-- Verified email identities must compare exactly after application lowercase normalization.
ALTER TABLE `users`
  MODIFY `email` VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
  MODIFY `verified_email_key` VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
ALTER TABLE `translation_tasks` MODIFY `entity_id` VARCHAR(64) NOT NULL;
-- Durable encrypted delivery outbox, including notifications required during anonymization.
ALTER TABLE `notification_deliveries` ADD COLUMN `payload_cipher` TEXT NULL;
