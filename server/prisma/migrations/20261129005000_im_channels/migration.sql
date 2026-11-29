-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('IM_MEDIA', 'MATCHING_ATTACHMENT', 'OPPORTUNITY_ATTACHMENT', 'ORG_PRODUCT_IMAGE', 'ORG_INVOICE', 'GEAR_MODEL_3D', 'COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `im_accounts` (
    `user_id` CHAR(26) NOT NULL,
    `vendor_user_id` VARCHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `im_accounts_vendor_user_id_key`(`vendor_user_id`),
    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `im_channels` (
    `id` CHAR(26) NOT NULL,
    `space_id` CHAR(26) NOT NULL,
    `vendor_group_id` VARCHAR(64) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `expires_at` DATETIME(3) NULL,
    `created_by` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `im_channels_space_id_key`(`space_id`),
    UNIQUE INDEX `im_channels_vendor_group_id_key`(`vendor_group_id`),
    INDEX `im_channels_status_expires_at_idx`(`status`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `im_conversations` (
    `id` CHAR(26) NOT NULL,
    `user_a` CHAR(26) NOT NULL,
    `user_b` CHAR(26) NOT NULL,
    `requested_by` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `last_message_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `im_conversations_user_b_status_idx`(`user_b`, `status`),
    UNIQUE INDEX `im_conversations_user_a_user_b_key`(`user_a`, `user_b`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `im_messages` (
    `provider` VARCHAR(20) NOT NULL DEFAULT 'MOCK',
    `id` CHAR(26) NOT NULL,
    `channel_id` CHAR(26) NULL,
    `conversation_id` CHAR(26) NULL,
    `sender_id` CHAR(26) NOT NULL,
    `receiver_id` CHAR(26) NULL,
    `kind` VARCHAR(16) NOT NULL,
    `text` TEXT NOT NULL,
    `file_id` CHAR(26) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
    `reason` VARCHAR(100) NULL,
    `safety` JSON NOT NULL,
    `vendor_message_id` VARCHAR(100) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `im_messages_channel_id_created_at_idx`(`channel_id`, `created_at`),
    INDEX `im_messages_file_id_idx`(`file_id`),
    INDEX `im_messages_conversation_id_created_at_idx`(`conversation_id`, `created_at`),
    INDEX `im_messages_status_created_at_idx`(`status`, `created_at`),
    INDEX `im_messages_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `im_access_logs` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `channel_id` CHAR(26) NOT NULL,
    `message_id` CHAR(26) NULL,
    `action` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `im_access_logs_channel_id_created_at_idx`(`channel_id`, `created_at`),
    INDEX `im_access_logs_created_at_idx`(`created_at`),
    INDEX `im_access_logs_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

UPDATE site_settings SET value=JSON_INSERT(value,'$.IM_MEDIA',JSON_OBJECT('mime',JSON_ARRAY('image/jpeg','image/png','image/webp','audio/mpeg','audio/mp4','audio/x-m4a','audio/aac','audio/webm','audio/wav','video/mp4','video/quicktime','video/webm','application/pdf'),'maxBytes',52428800,'bucket','PRIVATE')),version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.IM_MEDIA')=0;
