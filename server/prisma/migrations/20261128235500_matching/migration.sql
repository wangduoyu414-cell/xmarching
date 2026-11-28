-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('MATCHING_ATTACHMENT', 'ORG_PRODUCT_IMAGE', 'ORG_INVOICE', 'GEAR_MODEL_3D', 'COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `rfq_templates` (
    `id` CHAR(26) NOT NULL,
    `category_code` VARCHAR(64) NOT NULL,
    `fields` JSON NOT NULL,
    `required_attachments` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `rfq_templates_category_code_key`(`category_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matching_requests` (
    `id` CHAR(26) NOT NULL,
    `buyer_type` VARCHAR(20) NOT NULL,
    `buyer_id` CHAR(26) NOT NULL,
    `created_by` CHAR(26) NOT NULL,
    `category_code` VARCHAR(64) NOT NULL,
    `template_version` INTEGER NOT NULL,
    `template_snapshot` JSON NOT NULL,
    `fields` JSON NOT NULL,
    `quantity` INTEGER NOT NULL,
    `delivery_date` DATE NOT NULL,
    `budget_min` INTEGER NULL,
    `budget_max` INTEGER NULL,
    `currency` CHAR(3) NOT NULL,
    `region_code` VARCHAR(32) NOT NULL,
    `attachments` JSON NOT NULL,
    `audience` VARCHAR(20) NOT NULL,
    `selected_org_ids` JSON NOT NULL,
    `anonymous` BOOLEAN NOT NULL DEFAULT false,
    `display_name` VARCHAR(200) NULL,
    `checklist_item_id` CHAR(26) NULL,
    `event_id` CHAR(26) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `expires_at` DATETIME(3) NOT NULL,
    `published_at` DATETIME(3) NULL,
    `close_reason` VARCHAR(2000) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `matching_requests_status_expires_at_idx`(`status`, `expires_at`),
    INDEX `matching_requests_buyer_type_buyer_id_created_at_idx`(`buyer_type`, `buyer_id`, `created_at`),
    INDEX `matching_requests_category_code_status_region_code_idx`(`category_code`, `status`, `region_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matching_quotes` (
    `id` CHAR(26) NOT NULL,
    `request_id` CHAR(26) NOT NULL,
    `provider_type` VARCHAR(20) NOT NULL,
    `provider_id` CHAR(26) NOT NULL,
    `created_by` CHAR(26) NOT NULL,
    `amount` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `lead_time_days` INTEGER NOT NULL,
    `sample_offered` BOOLEAN NOT NULL,
    `notes` TEXT NULL,
    `attachments` JSON NOT NULL,
    `valid_until` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `matching_quotes_provider_type_provider_id_created_at_idx`(`provider_type`, `provider_id`, `created_at`),
    INDEX `matching_quotes_status_valid_until_idx`(`status`, `valid_until`),
    UNIQUE INDEX `matching_quotes_request_id_provider_type_provider_id_key`(`request_id`, `provider_type`, `provider_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matching_deals` (
    `id` CHAR(26) NOT NULL,
    `request_id` CHAR(26) NOT NULL,
    `quote_id` CHAR(26) NOT NULL,
    `buyer_type` VARCHAR(20) NOT NULL,
    `buyer_id` CHAR(26) NOT NULL,
    `provider_type` VARCHAR(20) NOT NULL,
    `provider_id` CHAR(26) NOT NULL,
    `amount` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `mode` VARCHAR(20) NOT NULL DEFAULT 'MATCH_ONLY',
    `status` VARCHAR(30) NOT NULL DEFAULT 'AWARDED',
    `commission_rate` DECIMAL(7, 4) NOT NULL DEFAULT 0,
    `commission_amount` INTEGER NOT NULL DEFAULT 0,
    `payment_id` CHAR(26) NULL,
    `settlement_id` CHAR(26) NULL,
    `delivery_note` TEXT NULL,
    `attachment_ids` JSON NOT NULL,
    `delivered_at` DATETIME(3) NULL,
    `buyer_confirmed_at` DATETIME(3) NULL,
    `provider_confirmed_at` DATETIME(3) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `auto_confirm_at` DATETIME(3) NULL,
    `dispute_case_id` CHAR(26) NULL,
    `cancel_requested_by` VARCHAR(20) NULL,
    `cancel_reason` VARCHAR(2000) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `matching_deals_request_id_key`(`request_id`),
    UNIQUE INDEX `matching_deals_quote_id_key`(`quote_id`),
    INDEX `matching_deals_buyer_type_buyer_id_status_idx`(`buyer_type`, `buyer_id`, `status`),
    INDEX `matching_deals_provider_type_provider_id_status_idx`(`provider_type`, `provider_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `deal_reviews` (
    `id` CHAR(26) NOT NULL,
    `deal_id` CHAR(26) NOT NULL,
    `reviewer_user_id` CHAR(26) NOT NULL,
    `provider_type` VARCHAR(20) NOT NULL,
    `provider_id` CHAR(26) NOT NULL,
    `quality` INTEGER NOT NULL,
    `timeliness` INTEGER NOT NULL,
    `communication` INTEGER NOT NULL,
    `value` INTEGER NOT NULL,
    `text` TEXT NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'PENDING_REVIEW',
    `reply` TEXT NULL,
    `replied_by` CHAR(26) NULL,
    `reply_status` VARCHAR(30) NULL,
    `reply_version` INTEGER NOT NULL DEFAULT 1,
    `reply_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `deal_reviews_deal_id_key`(`deal_id`),
    INDEX `deal_reviews_provider_type_provider_id_status_created_at_idx`(`provider_type`, `provider_id`, `status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `matching_quotes` ADD CONSTRAINT `matching_quotes_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `matching_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matching_deals` ADD CONSTRAINT `matching_deals_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `matching_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matching_deals` ADD CONSTRAINT `matching_deals_quote_id_fkey` FOREIGN KEY (`quote_id`) REFERENCES `matching_quotes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `deal_reviews` ADD CONSTRAINT `deal_reviews_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `matching_deals`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Extend upload limits without replacing local settings or enabling features.
UPDATE site_settings SET value=JSON_INSERT(value,'$.MATCHING_ATTACHMENT',JSON_OBJECT('mime',JSON_ARRAY('application/pdf','image/jpeg','image/png','image/webp'),'maxBytes',20971520,'bucket','PRIVATE')),version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.MATCHING_ATTACHMENT')=0;
