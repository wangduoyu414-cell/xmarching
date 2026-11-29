-- AlterTable
ALTER TABLE `payments` MODIFY `business_type` ENUM('ORDER', 'REGISTRATION', 'LEARN_ORDER', 'ORG_SUBSCRIPTION', 'MATCHING_DEAL') NOT NULL;

-- AlterTable
ALTER TABLE `matching_deals` ADD COLUMN `auto_confirm_days` INTEGER NOT NULL DEFAULT 7,
    ADD COLUMN `paid_at` DATETIME(3) NULL,
    ADD COLUMN `payer_user_id` CHAR(26) NULL,
    ADD COLUMN `payment_deadline_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `matching_payout_accounts` (
    `org_id` CHAR(26) NOT NULL,
    `provider` VARCHAR(30) NOT NULL DEFAULT 'MOCK',
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `account_ref` VARCHAR(100) NULL,
    `reason` VARCHAR(500) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `matching_payout_accounts_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`org_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matching_settlements` (
    `id` CHAR(26) NOT NULL,
    `deal_id` CHAR(26) NOT NULL,
    `provider_id` CHAR(26) NOT NULL,
    `provider` VARCHAR(30) NOT NULL DEFAULT 'MOCK',
    `gross_amount` INTEGER NOT NULL,
    `commission` INTEGER NOT NULL,
    `net_amount` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `split_request_no` VARCHAR(64) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `reference` VARCHAR(150) NULL,
    `failure` VARCHAR(500) NULL,
    `lease_until` DATETIME(3) NULL,
    `settled_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `matching_settlements_deal_id_key`(`deal_id`),
    UNIQUE INDEX `matching_settlements_split_request_no_key`(`split_request_no`),
    INDEX `matching_settlements_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matching_disputes` (
    `id` CHAR(26) NOT NULL,
    `deal_id` CHAR(26) NOT NULL,
    `opened_by` CHAR(26) NOT NULL,
    `reason` TEXT NOT NULL,
    `previous_status` VARCHAR(30) NOT NULL,
    `decision` VARCHAR(20) NULL,
    `resolution_reason` TEXT NULL,
    `resolved_by` CHAR(26) NULL,
    `resolved_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `matching_disputes_deal_id_key`(`deal_id`),
    INDEX `matching_disputes_resolved_at_created_at_idx`(`resolved_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
