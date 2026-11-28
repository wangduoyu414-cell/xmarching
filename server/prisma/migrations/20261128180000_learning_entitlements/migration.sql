-- AlterTable
ALTER TABLE `status_logs` MODIFY `entity_type` ENUM('LEARN_ORDER', 'REGISTRATION', 'ORDER', 'MEMBERSHIP', 'ENROLLMENT') NOT NULL;

-- AlterTable
ALTER TABLE `payments` MODIFY `business_type` ENUM('ORDER', 'REGISTRATION', 'LEARN_ORDER') NOT NULL;

-- AlterTable
ALTER TABLE `guardian_requests` ADD COLUMN `purchase` JSON NULL;

-- CreateTable
CREATE TABLE `learn_packages` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(200) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `resource_type` VARCHAR(16) NOT NULL,
    `resource_ids` JSON NOT NULL,
    `monthly_price` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `learn_packages_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `entitlements` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `package_id` CHAR(26) NOT NULL,
    `resource_type` VARCHAR(16) NOT NULL,
    `resource_id` CHAR(26) NOT NULL,
    `source` VARCHAR(16) NOT NULL,
    `source_id` CHAR(26) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    `valid_from` DATETIME(3) NOT NULL,
    `valid_to` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `entitlements_user_id_status_valid_to_idx`(`user_id`, `status`, `valid_to`),
    INDEX `entitlements_source_source_id_idx`(`source`, `source_id`),
    UNIQUE INDEX `entitlements_user_id_source_source_id_resource_type_resource_key`(`user_id`, `source`, `source_id`, `resource_type`, `resource_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `group_activations` (
    `id` CHAR(26) NOT NULL,
    `buyer_type` VARCHAR(16) NOT NULL,
    `buyer_id` CHAR(26) NOT NULL,
    `package_id` CHAR(26) NOT NULL,
    `snapshot` JSON NOT NULL,
    `seats` INTEGER NOT NULL,
    `used_seats` INTEGER NOT NULL DEFAULT 0,
    `valid_from` DATETIME(3) NOT NULL,
    `valid_to` DATETIME(3) NOT NULL,
    `payment_id` CHAR(26) NULL,
    `grant_reason` VARCHAR(500) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING_PAYMENT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `group_activations_buyer_type_buyer_id_status_idx`(`buyer_type`, `buyer_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `group_seats` (
    `group_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `allocated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `group_seats_user_id_idx`(`user_id`),
    PRIMARY KEY (`group_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `redeem_code_batches` (
    `id` CHAR(26) NOT NULL,
    `package_id` CHAR(26) NOT NULL,
    `snapshot` JSON NOT NULL,
    `count` INTEGER NOT NULL,
    `months` INTEGER NOT NULL,
    `valid_to` DATETIME(3) NOT NULL,
    `channel` VARCHAR(200) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `redeem_codes` (
    `id` CHAR(26) NOT NULL,
    `batch_id` CHAR(26) NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `code_cipher` TEXT NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    `used_by` CHAR(26) NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `redeem_codes_code_hash_key`(`code_hash`),
    INDEX `redeem_codes_batch_id_status_idx`(`batch_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `learn_orders` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `package_id` CHAR(26) NOT NULL,
    `group_activation_id` CHAR(26) NULL,
    `guardian_consent_id` CHAR(26) NULL,
    `snapshot` JSON NOT NULL,
    `months` INTEGER NOT NULL,
    `amount` INTEGER NOT NULL,
    `amount_base` INTEGER NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'AWAITING_PAYMENT',
    `payment_deadline_at` DATETIME(3) NOT NULL,
    `payment_id` CHAR(26) NULL,
    `paid_at` DATETIME(3) NULL,
    `receipt` JSON NULL,
    `refunded_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `learn_orders_group_activation_id_key`(`group_activation_id`),
    UNIQUE INDEX `learn_orders_guardian_consent_id_key`(`guardian_consent_id`),
    INDEX `learn_orders_user_id_status_idx`(`user_id`, `status`),
    INDEX `learn_orders_status_payment_deadline_at_idx`(`status`, `payment_deadline_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
