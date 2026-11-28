-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('ORG_PRODUCT_IMAGE', 'ORG_INVOICE', 'GEAR_MODEL_3D', 'COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- AlterTable
ALTER TABLE `payments` MODIFY `business_type` ENUM('ORDER', 'REGISTRATION', 'LEARN_ORDER', 'ORG_SUBSCRIPTION') NOT NULL;

-- CreateTable
CREATE TABLE `org_plans` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `annual_price` INTEGER NOT NULL,
    `currency` VARCHAR(3) NOT NULL,
    `benefits` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `org_plans_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `org_promotions` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `value` DECIMAL(16, 4) NOT NULL,
    `duration_months` INTEGER NOT NULL,
    `join_from` DATETIME(3) NOT NULL,
    `join_to` DATETIME(3) NOT NULL,
    `org_types` JSON NOT NULL,
    `region_codes` JSON NOT NULL,
    `founding_partner_only` BOOLEAN NOT NULL,
    `auto_apply` BOOLEAN NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 0,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `org_subscriptions` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `plan_id` CHAR(26) NOT NULL,
    `promotion_id` CHAR(26) NULL,
    `user_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING_PAYMENT',
    `pending_key` CHAR(26) NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `grace_until` DATETIME(3) NOT NULL,
    `months` INTEGER NOT NULL,
    `grace_days` INTEGER NOT NULL,
    `list_price` INTEGER NOT NULL,
    `pay_amount` INTEGER NOT NULL,
    `amount_base` INTEGER NOT NULL,
    `currency` VARCHAR(3) NOT NULL,
    `snapshot` JSON NOT NULL,
    `payment_deadline_at` DATETIME(3) NOT NULL,
    `payment_id` CHAR(26) NULL,
    `paid_offline` BOOLEAN NOT NULL DEFAULT false,
    `confirmed_by` CHAR(26) NULL,
    `paid_at` DATETIME(3) NULL,
    `refunded_at` DATETIME(3) NULL,
    `receipt` JSON NULL,
    `reminded_at` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `org_subscriptions_pending_key_key`(`pending_key`),
    INDEX `org_subscriptions_org_id_status_end_at_idx`(`org_id`, `status`, `end_at`),
    INDEX `org_subscriptions_status_payment_deadline_at_idx`(`status`, `payment_deadline_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `org_invoice_requests` (
    `id` CHAR(26) NOT NULL,
    `subscription_id` CHAR(26) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `tax_no` VARCHAR(200) NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `email` VARCHAR(200) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `file_id` CHAR(26) NULL,
    `reason` VARCHAR(2000) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `org_invoice_requests_subscription_id_key`(`subscription_id`),
    INDEX `org_invoice_requests_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `org_products` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `name` JSON NOT NULL,
    `description` JSON NULL,
    `image_file_ids` JSON NOT NULL,
    `gear_model_id` CHAR(26) NULL,
    `price` JSON NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `org_products_org_id_enabled_idx`(`org_id`, `enabled`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `org_subscriptions` ADD CONSTRAINT `org_subscriptions_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `org_subscriptions` ADD CONSTRAINT `org_subscriptions_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `org_plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `org_subscriptions` ADD CONSTRAINT `org_subscriptions_promotion_id_fkey` FOREIGN KEY (`promotion_id`) REFERENCES `org_promotions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `org_invoice_requests` ADD CONSTRAINT `org_invoice_requests_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `org_subscriptions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `org_products` ADD CONSTRAINT `org_products_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep existing upload settings and defaults closed.
UPDATE site_settings SET value=JSON_INSERT(value,'$.ORG_PRODUCT_IMAGE',JSON_OBJECT('mime',JSON_ARRAY('image/jpeg','image/png','image/webp'),'maxBytes',5242880,'bucket','PUBLIC')),version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.ORG_PRODUCT_IMAGE')=0;
UPDATE site_settings SET value=JSON_INSERT(value,'$.ORG_INVOICE',JSON_OBJECT('mime',JSON_ARRAY('application/pdf'),'maxBytes',10485760,'bucket','PRIVATE')),version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.ORG_INVOICE')=0;
