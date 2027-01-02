-- AlterTable
ALTER TABLE `payments` MODIFY `business_type` ENUM('MARKET_ORDER', 'ORDER', 'REGISTRATION', 'LEARN_ORDER', 'ORG_SUBSCRIPTION', 'MATCHING_DEAL', 'DRIVE_ORDER') NOT NULL;

-- CreateTable
CREATE TABLE `drive_files` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `size` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `status` ENUM('PENDING', 'READY', 'REMOVED') NOT NULL DEFAULT 'PENDING',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `upload_until` DATETIME(3) NOT NULL,
    `cleanup_at` DATETIME(3) NULL,

    INDEX `drive_files_user_id_status_upload_until_idx`(`user_id`, `status`, `upload_until`),
    INDEX `drive_files_user_id_name_idx`(`user_id`, `name`),
    INDEX `drive_files_cleanup_at_idx`(`cleanup_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `drive_orders` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `pack_name` VARCHAR(60) NOT NULL,
    `size_mib` INTEGER NOT NULL,
    `days` INTEGER NOT NULL,
    `amount` INTEGER NOT NULL,
    `status` ENUM('AWAITING_PAYMENT', 'CANCELLED', 'PAID', 'REFUNDED') NOT NULL DEFAULT 'AWAITING_PAYMENT',
    `payment_id` CHAR(26) NULL,
    `payment_deadline_at` DATETIME(3) NOT NULL,
    `paid_at` DATETIME(3) NULL,
    `expires_at` DATETIME(3) NULL,
    `refunded_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `drive_orders_payment_id_key`(`payment_id`),
    INDEX `drive_orders_user_id_status_expires_at_idx`(`user_id`, `status`, `expires_at`),
    INDEX `drive_orders_status_payment_deadline_at_idx`(`status`, `payment_deadline_at`),
    INDEX `drive_orders_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `drive_config` (
    `id` INTEGER NOT NULL,
    `value` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_by` CHAR(26) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
