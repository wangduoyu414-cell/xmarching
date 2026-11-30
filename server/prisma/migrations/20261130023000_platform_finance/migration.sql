ALTER TABLE `payments` ADD COLUMN `funding` JSON NULL, ADD COLUMN `channel_fee_amount` INTEGER NULL;
CREATE TABLE `platform_payout_accounts` (
 `id` CHAR(26) NOT NULL, `owner_type` VARCHAR(10) NOT NULL, `owner_id` CHAR(26) NOT NULL,
 `provider` VARCHAR(20) NOT NULL, `application_no` VARCHAR(64) NOT NULL, `merchant_id` VARCHAR(64) NULL,
 `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING', `provider_status` VARCHAR(64) NULL,
 `checked_at` DATETIME(3) NULL, `version` INTEGER NOT NULL DEFAULT 1,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`), UNIQUE INDEX `platform_payout_accounts_owner_type_owner_id_provider_key` (`owner_type`,`owner_id`,`provider`),
 UNIQUE INDEX `platform_payout_accounts_provider_merchant_id_key` (`provider`,`merchant_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `platform_settlements` (
 `payment_id` CHAR(26) NOT NULL, `request_no` CHAR(26) NOT NULL,
 `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING', `commission` INTEGER NOT NULL,
 `net_amount` INTEGER NOT NULL, `fee_amount` INTEGER NOT NULL,
 `reference` VARCHAR(150) NULL, `failure` VARCHAR(80) NULL, `lease_until` DATETIME(3) NULL,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`payment_id`), UNIQUE INDEX `platform_settlements_request_no_key` (`request_no`),
 INDEX `platform_settlements_status_updated_at_idx` (`status`,`updated_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
