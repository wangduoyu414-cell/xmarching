ALTER TABLE `notification_templates` MODIFY `channel` ENUM('SMS','EMAIL','INBOX','WECHAT_SUBSCRIBE') NOT NULL;
CREATE TABLE `wechat_subscriptions` (
 `id` CHAR(64) NOT NULL, `app_id` VARCHAR(32) NOT NULL, `open_id_hash` CHAR(64) NOT NULL,
 `template_id` VARCHAR(64) NOT NULL, `credits` INTEGER NOT NULL DEFAULT 0,
 `granted_at` DATETIME(3) NOT NULL, `revoked_at` DATETIME(3) NULL,
 PRIMARY KEY (`id`), INDEX `wechat_subscriptions_app_id_open_id_hash_idx` (`app_id`,`open_id_hash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `wechat_notices` (
 `id` CHAR(26) NOT NULL, `app_id` VARCHAR(32) NOT NULL, `notification_id` CHAR(26) NOT NULL,
 `template_id` CHAR(26) NOT NULL, `user_id` CHAR(26) NOT NULL, `status` VARCHAR(20) NOT NULL,
 `error_code` VARCHAR(64) NULL, `not_before` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`), UNIQUE INDEX `wechat_notices_app_id_notification_id_key` (`app_id`,`notification_id`),
 INDEX `wechat_notices_status_not_before_idx` (`status`,`not_before`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `wechat_notice_events` (
 `id` CHAR(64) NOT NULL, `app_id` VARCHAR(32) NOT NULL, `open_id_hash` CHAR(64) NOT NULL,
 `template_id` VARCHAR(64) NOT NULL, `event` VARCHAR(40) NOT NULL, `vendor_message_id` VARCHAR(64) NULL,
 `result` VARCHAR(32) NOT NULL, `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (`id`), INDEX `wechat_notice_events_created_at_idx` (`created_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
