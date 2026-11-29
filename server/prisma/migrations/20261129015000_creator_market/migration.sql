-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('MARKET_ASSET', 'ASSESSMENT_AUDIO', 'IM_MEDIA', 'MATCHING_ATTACHMENT', 'OPPORTUNITY_ATTACHMENT', 'ORG_PRODUCT_IMAGE', 'ORG_INVOICE', 'GEAR_MODEL_3D', 'COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- AlterTable
ALTER TABLE `payments` MODIFY `business_type` ENUM('MARKET_ORDER', 'ORDER', 'REGISTRATION', 'LEARN_ORDER', 'ORG_SUBSCRIPTION', 'MATCHING_DEAL') NOT NULL;

-- CreateTable
CREATE TABLE `creator_profiles` (
    `id` CHAR(26) NOT NULL,
    `owner_type` VARCHAR(10) NOT NULL,
    `owner_id` CHAR(26) NOT NULL,
    `display_name` VARCHAR(200) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `contract_ref` VARCHAR(64) NULL,
    `payout_ref_cipher` TEXT NULL,
    `tax_info_cipher` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `creator_profiles_owner_type_owner_id_key`(`owner_type`, `owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `market_items` (
    `id` CHAR(26) NOT NULL,
    `creator_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(25) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NOT NULL,
    `preview_timeline_id` CHAR(26) NULL,
    `file_ids` JSON NOT NULL,
    `price` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'CNY',
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `reason` TEXT NULL,
    `reviewed_by` CHAR(26) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `market_items_creator_id_status_idx`(`creator_id`, `status`),
    INDEX `market_items_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `market_licenses` (
    `id` CHAR(26) NOT NULL,
    `item_id` CHAR(26) NOT NULL,
    `creator_id` CHAR(26) NOT NULL,
    `buyer_user_id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `season_id` CHAR(26) NOT NULL,
    `item_version` INTEGER NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `file_ids` JSON NOT NULL,
    `watermark_code` VARCHAR(64) NOT NULL,
    `amount` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'CNY',
    `creator_rate_bps` INTEGER NOT NULL,
    `fee_rate_bps` INTEGER NOT NULL,
    `fees` INTEGER NOT NULL DEFAULT 0,
    `creator_amount` INTEGER NOT NULL DEFAULT 0,
    `guardian_consent_id` CHAR(26) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'AWAITING_PAYMENT',
    `payment_deadline_at` DATETIME(3) NULL,
    `payment_id` CHAR(26) NULL,
    `paid_at` DATETIME(3) NULL,
    `refunded_at` DATETIME(3) NULL,
    `settlement_id` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `market_licenses_watermark_code_key`(`watermark_code`),
    UNIQUE INDEX `market_licenses_payment_id_key`(`payment_id`),
    INDEX `market_licenses_item_id_team_id_season_id_status_idx`(`item_id`, `team_id`, `season_id`, `status`),
    INDEX `market_licenses_buyer_user_id_created_at_idx`(`buyer_user_id`, `created_at`),
    INDEX `market_licenses_creator_id_paid_at_settlement_id_idx`(`creator_id`, `paid_at`, `settlement_id`),
    INDEX `market_licenses_status_payment_deadline_at_idx`(`status`, `payment_deadline_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `revenue_share_rules` (
    `id` CHAR(26) NOT NULL,
    `level` VARCHAR(20) NOT NULL,
    `ref_id` VARCHAR(64) NOT NULL,
    `creator_rate_bps` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `revenue_share_rules_level_ref_id_key`(`level`, `ref_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `creator_settlements` (
    `id` CHAR(26) NOT NULL,
    `creator_id` CHAR(26) NOT NULL,
    `period` CHAR(7) NOT NULL,
    `gross` INTEGER NOT NULL,
    `fees` INTEGER NOT NULL,
    `refunds` INTEGER NOT NULL,
    `net` INTEGER NOT NULL,
    `creator_amount` INTEGER NOT NULL,
    `tax_withheld` INTEGER NOT NULL DEFAULT 0,
    `invoice_status` VARCHAR(20) NOT NULL DEFAULT 'NOT_PROVIDED',
    `invoice_ref` VARCHAR(200) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `currency` CHAR(3) NOT NULL DEFAULT 'CNY',
    `provider` VARCHAR(20) NOT NULL DEFAULT 'MOCK',
    `request_no` CHAR(26) NOT NULL,
    `reference` VARCHAR(200) NULL,
    `paid_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `creator_settlements_request_no_key`(`request_no`),
    UNIQUE INDEX `creator_settlements_creator_id_period_key`(`creator_id`, `period`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `market_purchase_consents` (
    `id` CHAR(26) NOT NULL,
    `child_user_id` CHAR(26) NOT NULL,
    `guardian_user_id` CHAR(26) NOT NULL,
    `binding_id` CHAR(26) NOT NULL,
    `item_id` CHAR(26) NOT NULL,
    `item_version` INTEGER NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `season_id` CHAR(26) NOT NULL,
    `amount` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `expires_at` DATETIME(3) NOT NULL,
    `decided_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `market_purchase_consents_guardian_user_id_status_idx`(`guardian_user_id`, `status`),
    INDEX `market_purchase_consents_child_user_id_status_idx`(`child_user_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- Add only the new private purpose; preserve existing limits.
UPDATE site_settings SET value=JSON_SET(value,'$.MARKET_ASSET',JSON_OBJECT('mime',JSON_ARRAY('application/pdf','model/gltf-binary'),'maxBytes',20971520,'bucket','PRIVATE')),version=version+1 WHERE `key`='upload.limits' AND JSON_EXTRACT(value,'$.MARKET_ASSET') IS NULL;
