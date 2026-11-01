-- CreateTable
CREATE TABLE `locales` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `code` VARCHAR(10) NOT NULL,
    `native_name` VARCHAR(50) NOT NULL,
    `english_name` VARCHAR(50) NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `is_default` BOOLEAN NOT NULL,
    `fallback_chain` JSON NOT NULL,
    `default_currency` CHAR(3) NOT NULL,
    `direction` ENUM('LTR', 'RTL') NOT NULL DEFAULT 'LTR',
    `sort` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `currencies` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `code` CHAR(3) NOT NULL,
    `symbol` VARCHAR(8) NOT NULL,
    `name` JSON NOT NULL,
    `exponent` TINYINT NOT NULL,
    `rounding_unit` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exchange_rate_snapshots` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `base` CHAR(3) NOT NULL,
    `rates` JSON NOT NULL,
    `source` VARCHAR(30) NOT NULL,
    `as_of` DATETIME(3) NOT NULL,
    `is_manual` BOOLEAN NOT NULL,
    `created_by` CHAR(26) NULL,

    INDEX `exchange_rate_snapshots_created_at_idx`(`created_at`),
    INDEX `exchange_rate_snapshots_is_manual_created_at_idx`(`is_manual`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `site_settings` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `key` VARCHAR(64) NOT NULL,
    `value` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `updated_by` CHAR(26) NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `glossary_terms` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `source_locale` VARCHAR(10) NOT NULL,
    `term` VARCHAR(100) NOT NULL,
    `translations` JSON NOT NULL,
    `note` VARCHAR(200) NULL,
    `enabled` BOOLEAN NOT NULL,

    UNIQUE INDEX `glossary_terms_source_locale_term_key`(`source_locale`, `term`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `countries` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `code` CHAR(2) NOT NULL,
    `name` JSON NOT NULL,
    `calling_code` VARCHAR(6) NOT NULL,
    `lat` DECIMAL(9, 6) NOT NULL,
    `lng` DECIMAL(9, 6) NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `files` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `bucket` ENUM('PUBLIC', 'PRIVATE') NOT NULL,
    `object_key` VARCHAR(255) NOT NULL,
    `purpose` ENUM('AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT') NOT NULL,
    `original_name` VARCHAR(255) NOT NULL,
    `mime` VARCHAR(100) NOT NULL,
    `size` INTEGER NOT NULL,
    `width` INTEGER NULL,
    `height` INTEGER NULL,
    `owner_type` ENUM('USER', 'ADMIN') NOT NULL,
    `owner_id` CHAR(26) NOT NULL,
    `status` ENUM('PENDING', 'READY', 'DELETED') NOT NULL,
    `alt` JSON NULL,
    `ready_at` DATETIME(3) NULL,

    UNIQUE INDEX `files_object_key_key`(`object_key`),
    INDEX `files_owner_type_owner_id_idx`(`owner_type`, `owner_id`),
    INDEX `files_status_created_at_idx`(`status`, `created_at`),
    INDEX `files_purpose_idx`(`purpose`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sequences` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `name` VARCHAR(64) NOT NULL,
    `value` BIGINT NOT NULL,

    PRIMARY KEY (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `status_logs` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `entity_type` ENUM('REGISTRATION', 'ORDER', 'MEMBERSHIP') NOT NULL,
    `entity_id` CHAR(26) NOT NULL,
    `from_status` VARCHAR(30) NULL,
    `to_status` VARCHAR(30) NOT NULL,
    `action` VARCHAR(40) NOT NULL,
    `actor_type` ENUM('USER', 'ADMIN', 'SYSTEM') NOT NULL,
    `actor_id` CHAR(26) NULL,
    `remark` VARCHAR(500) NULL,
    `data` JSON NULL,

    INDEX `status_logs_entity_type_entity_id_created_at_idx`(`entity_type`, `entity_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admins` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `username` VARCHAR(50) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `display_name` VARCHAR(50) NOT NULL,
    `email` VARCHAR(254) NULL,
    `phone` VARCHAR(20) NULL,
    `status` ENUM('ACTIVE', 'DISABLED') NOT NULL,
    `totp_secret_cipher` VARCHAR(255) NULL,
    `totp_enabled` BOOLEAN NOT NULL,
    `must_change_password` BOOLEAN NOT NULL,
    `failed_login_count` INTEGER NOT NULL DEFAULT 0,
    `locked_until` DATETIME(3) NULL,
    `last_login_at` DATETIME(3) NULL,
    `last_login_ip` VARCHAR(45) NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `admins_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `roles` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(50) NOT NULL,
    `description` VARCHAR(200) NULL,
    `permissions` JSON NOT NULL,
    `built_in` BOOLEAN NOT NULL,

    UNIQUE INDEX `roles_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admin_roles` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `admin_id` CHAR(26) NOT NULL,
    `role_id` CHAR(26) NOT NULL,

    PRIMARY KEY (`admin_id`, `role_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admin_sessions` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `admin_id` CHAR(26) NOT NULL,
    `refresh_token_hash` CHAR(64) NOT NULL,
    `family_id` CHAR(26) NOT NULL,
    `ip` VARCHAR(45) NOT NULL,
    `ua` VARCHAR(255) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `replaced_by_id` CHAR(26) NULL,

    UNIQUE INDEX `admin_sessions_refresh_token_hash_key`(`refresh_token_hash`),
    INDEX `admin_sessions_family_id_revoked_at_idx`(`family_id`, `revoked_at`),
    INDEX `admin_sessions_expires_at_idx`(`expires_at`),
    INDEX `admin_sessions_admin_id_revoked_at_idx`(`admin_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `admin_id` CHAR(26) NULL,
    `action` VARCHAR(60) NOT NULL,
    `resource_type` VARCHAR(40) NOT NULL,
    `resource_id` CHAR(26) NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `reason` VARCHAR(200) NULL,
    `ip` VARCHAR(45) NOT NULL,
    `ua` VARCHAR(255) NOT NULL,

    INDEX `audit_logs_resource_type_resource_id_idx`(`resource_type`, `resource_id`),
    INDEX `audit_logs_admin_id_created_at_idx`(`admin_id`, `created_at`),
    INDEX `audit_logs_action_created_at_idx`(`action`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `translation_tasks` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `entity_type` VARCHAR(40) NOT NULL,
    `entity_id` CHAR(26) NOT NULL,
    `source_locale` VARCHAR(10) NOT NULL,
    `target_locales` JSON NOT NULL,
    `fields` JSON NULL,
    `overwrite` BOOLEAN NOT NULL,
    `status` ENUM('QUEUED', 'RUNNING', 'DONE', 'PARTIAL', 'FAILED') NOT NULL,
    `char_count` INTEGER NOT NULL DEFAULT 0,
    `result` JSON NULL,
    `requested_by` CHAR(26) NULL,
    `finished_at` DATETIME(3) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `nickname` VARCHAR(30) NOT NULL,
    `avatar_file_id` CHAR(26) NULL,
    `real_name` VARCHAR(50) NULL,
    `phone_country_code` VARCHAR(6) NULL,
    `phone` VARCHAR(20) NULL,
    `phone_verified_at` DATETIME(3) NULL,
    `verified_phone_key` VARCHAR(20) NULL,
    `email` VARCHAR(254) NULL,
    `email_verified_at` DATETIME(3) NULL,
    `verified_email_key` VARCHAR(254) NULL,
    `birth_date` DATE NULL,
    `occupation` VARCHAR(50) NULL,
    `country` CHAR(2) NULL,
    `region` VARCHAR(100) NULL,
    `password_hash` VARCHAR(255) NULL,
    `locale` VARCHAR(10) NOT NULL,
    `currency` CHAR(3) NULL,
    `status` ENUM('ACTIVE', 'DISABLED', 'DELETION_PENDING', 'DELETED') NOT NULL,
    `is_minor` BOOLEAN NOT NULL,
    `guardian_name` VARCHAR(50) NULL,
    `guardian_phone` VARCHAR(20) NULL,
    `guardian_consent_at` DATETIME(3) NULL,
    `disabled_reason` VARCHAR(200) NULL,
    `register_channel` ENUM('SMS', 'EMAIL', 'WECHAT_OPEN', 'WECHAT_MP', 'QQ', 'XHS', 'GOOGLE', 'APPLE') NOT NULL,
    `registered_ip` VARCHAR(45) NOT NULL,
    `last_login_at` DATETIME(3) NULL,
    `last_login_ip` VARCHAR(45) NULL,

    UNIQUE INDEX `users_verified_phone_key_key`(`verified_phone_key`),
    UNIQUE INDEX `users_verified_email_key_key`(`verified_email_key`),
    INDEX `users_phone_country_code_phone_idx`(`phone_country_code`, `phone`),
    INDEX `users_email_idx`(`email`),
    INDEX `users_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_sessions` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `refresh_token_hash` CHAR(64) NOT NULL,
    `family_id` CHAR(26) NOT NULL,
    `ip` VARCHAR(45) NOT NULL,
    `ua` VARCHAR(255) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `last_used_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `revoke_reason` VARCHAR(30) NULL,
    `replaced_by_id` CHAR(26) NULL,

    UNIQUE INDEX `user_sessions_refresh_token_hash_key`(`refresh_token_hash`),
    INDEX `user_sessions_user_id_revoked_at_idx`(`user_id`, `revoked_at`),
    INDEX `user_sessions_family_id_revoked_at_idx`(`family_id`, `revoked_at`),
    INDEX `user_sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_identities` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `provider` ENUM('WECHAT_OPEN', 'WECHAT_MP', 'QQ', 'XHS', 'GOOGLE', 'APPLE') NOT NULL,
    `open_id` VARCHAR(128) NOT NULL,
    `union_id` VARCHAR(128) NULL,
    `profile` JSON NOT NULL,

    INDEX `user_identities_union_id_idx`(`union_id`),
    UNIQUE INDEX `user_identities_provider_open_id_key`(`provider`, `open_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `verification_logs` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `channel` ENUM('SMS', 'EMAIL') NOT NULL,
    `target_masked` VARCHAR(64) NOT NULL,
    `target_hash` CHAR(64) NOT NULL,
    `scene` ENUM('LOGIN', 'REGISTER', 'RESET_PASSWORD', 'VERIFY_OLD', 'VERIFY_NEW', 'VERIFY_CONTACT', 'DELETE_ACCOUNT', 'BIND') NOT NULL,
    `ip` VARCHAR(45) NOT NULL,
    `device_id` VARCHAR(64) NULL,
    `result` ENUM('SENT', 'FAILED', 'BLOCKED', 'MOCK') NOT NULL,
    `block_reason` VARCHAR(40) NULL,
    `provider` VARCHAR(20) NOT NULL,
    `provider_message_id` VARCHAR(100) NULL,

    INDEX `verification_logs_target_hash_created_at_idx`(`target_hash`, `created_at`),
    INDEX `verification_logs_ip_created_at_idx`(`ip`, `created_at`),
    INDEX `verification_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consents` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `doc_key` ENUM('USER_AGREEMENT', 'PRIVACY_POLICY', 'MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE', 'GUARDIAN_NOTICE') NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `locale` VARCHAR(10) NOT NULL,
    `accepted_at` DATETIME(3) NOT NULL,
    `ip` VARCHAR(45) NOT NULL,
    `ua` VARCHAR(255) NOT NULL,

    INDEX `consents_user_id_doc_key_idx`(`user_id`, `doc_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `account_deletions` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `status` ENUM('PENDING', 'CANCELLED', 'COMPLETED') NOT NULL,
    `reason` VARCHAR(500) NULL,
    `requested_at` DATETIME(3) NOT NULL,
    `scheduled_at` DATETIME(3) NOT NULL,
    `cancelled_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,

    INDEX `account_deletions_status_scheduled_at_idx`(`status`, `scheduled_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_addresses` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `receiver_name` VARCHAR(50) NOT NULL,
    `phone_country_code` VARCHAR(6) NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `country` CHAR(2) NOT NULL,
    `province` VARCHAR(50) NOT NULL,
    `city` VARCHAR(50) NOT NULL,
    `district` VARCHAR(50) NULL,
    `address_line` VARCHAR(200) NOT NULL,
    `postcode` VARCHAR(20) NULL,
    `is_default` BOOLEAN NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `membership_levels` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` JSON NOT NULL,
    `description` JSON NOT NULL,
    `registration_discount_rate` DECIMAL(4, 3) NULL,
    `validity_months` INTEGER NULL,
    `requires_review` BOOLEAN NOT NULL,
    `enabled` BOOLEAN NOT NULL,

    UNIQUE INDEX `membership_levels_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `memberships` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `level_id` CHAR(26) NOT NULL,
    `type` ENUM('INDIVIDUAL', 'ORGANIZATION') NOT NULL,
    `role` ENUM('ENTHUSIAST', 'COACH_JUDGE', 'TEAM_LEADER', 'OTHER') NOT NULL,
    `real_name` VARCHAR(50) NULL,
    `id_type` ENUM('ID_CARD', 'PASSPORT', 'OTHER') NOT NULL,
    `id_number_cipher` VARCHAR(512) NULL,
    `id_number_key_version` INTEGER NOT NULL,
    `id_number_hash` CHAR(64) NULL,
    `id_number_masked` VARCHAR(40) NULL,
    `phone_country_code` VARCHAR(6) NULL,
    `phone` VARCHAR(20) NULL,
    `email` VARCHAR(254) NULL,
    `country` CHAR(2) NOT NULL,
    `region` VARCHAR(100) NOT NULL,
    `occupation` VARCHAR(50) NOT NULL,
    `organization_name` VARCHAR(100) NULL,
    `remark` VARCHAR(500) NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED', 'WITHDRAWN') NOT NULL,
    `active_key` CHAR(26) NULL,
    `active_id_hash` CHAR(64) NULL,
    `member_no` VARCHAR(20) NULL,
    `valid_from` DATETIME(3) NULL,
    `valid_to` DATETIME(3) NULL,
    `expiry_reminded_at` DATETIME(3) NULL,
    `reviewed_by` CHAR(26) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reject_reason` VARCHAR(200) NULL,
    `revoke_reason` VARCHAR(200) NULL,
    `consent_versions` JSON NOT NULL,
    `submitted_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `memberships_active_key_key`(`active_key`),
    UNIQUE INDEX `memberships_active_id_hash_key`(`active_id_hash`),
    UNIQUE INDEX `memberships_member_no_key`(`member_no`),
    INDEX `memberships_status_submitted_at_idx`(`status`, `submitted_at`),
    INDEX `memberships_user_id_idx`(`user_id`),
    INDEX `memberships_id_number_hash_idx`(`id_number_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `seasons` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `year` INTEGER NOT NULL,
    `name` JSON NOT NULL,
    `is_current` BOOLEAN NOT NULL,
    `notice` JSON NOT NULL,
    `schedule_note` JSON NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED') NOT NULL,

    UNIQUE INDEX `seasons_year_key`(`year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `events` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `slug` VARCHAR(80) NOT NULL,
    `season_id` CHAR(26) NOT NULL,
    `name` JSON NOT NULL,
    `summary` JSON NOT NULL,
    `description` JSON NOT NULL,
    `cover_file_id` CHAR(26) NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `timezone` VARCHAR(40) NOT NULL,
    `country` CHAR(2) NOT NULL,
    `city` JSON NOT NULL,
    `venue` JSON NOT NULL,
    `map_url` VARCHAR(500) NULL,
    `divisions` JSON NOT NULL,
    `price_base` INTEGER NULL,
    `price_overrides` INTEGER NOT NULL,
    `fee_unit` ENUM('PER_TEAM', 'PER_PERSON') NOT NULL DEFAULT 'PER_TEAM',
    `fee_note` JSON NULL,
    `member_discount_rate` DECIMAL(4, 3) NULL,
    `registration_mode` ENUM('CONTACT', 'ONLINE') NOT NULL DEFAULT 'CONTACT',
    `registration_opens_at` DATETIME(3) NULL,
    `registration_closes_at` DATETIME(3) NULL,
    `quota` INTEGER NULL,
    `registration_status_override` ENUM('NOT_OPEN', 'OPEN', 'CLOSED', 'FULL') NULL,
    `allow_invitation_letter` BOOLEAN NOT NULL,
    `notes` JSON NOT NULL,
    `featured` BOOLEAN NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL,
    `published_at` DATETIME(3) NULL,
    `seo` JSON NOT NULL,

    UNIQUE INDEX `events_slug_key`(`slug`),
    INDEX `events_season_id_start_at_idx`(`season_id`, `start_at`),
    INDEX `events_status_start_at_idx`(`status`, `start_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `event_schedule_items` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `event_id` CHAR(26) NOT NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NULL,
    `title` JSON NOT NULL,
    `description` JSON NULL,
    `team_id` CHAR(26) NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `event_media` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `event_id` CHAR(26) NOT NULL,
    `type` ENUM('PHOTO', 'DOCUMENT') NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `caption` JSON NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `registrations` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `no` VARCHAR(20) NOT NULL,
    `target_type` ENUM('EVENT', 'TRAINING') NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NULL,
    `team_name` VARCHAR(100) NOT NULL,
    `team_name_key` VARCHAR(100) NOT NULL,
    `organization` VARCHAR(100) NULL,
    `country` CHAR(2) NOT NULL,
    `city` VARCHAR(50) NOT NULL,
    `leader_name` VARCHAR(50) NOT NULL,
    `leader_phone_country_code` VARCHAR(6) NOT NULL,
    `leader_phone` VARCHAR(20) NOT NULL,
    `leader_email` VARCHAR(254) NOT NULL,
    `member_count` INTEGER NOT NULL,
    `division_code` VARCHAR(30) NULL,
    `program_title` VARCHAR(100) NULL,
    `need_invitation_letter` BOOLEAN NOT NULL,
    `attachments` JSON NOT NULL,
    `member_no` VARCHAR(20) NULL,
    `membership_id` CHAR(26) NULL,
    `quote` JSON NOT NULL,
    `status` ENUM('SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'REFUNDED') NOT NULL,
    `active_key` VARCHAR(80) NULL,
    `team_active_key` VARCHAR(160) NULL,
    `approved_at` DATETIME(3) NULL,
    `payment_deadline_at` DATETIME(3) NULL,
    `payment_reminded_at` DATETIME(3) NULL,
    `paid_amount` INTEGER NULL,
    `paid_currency` CHAR(3) NULL,
    `paid_amount_base` INTEGER NULL,
    `payment_method` ENUM('OFFLINE_WECHAT', 'OFFLINE_ALIPAY', 'BANK_TRANSFER', 'CASH', 'PAYPAL_MANUAL', 'OTHER') NULL,
    `payment_remark` VARCHAR(200) NULL,
    `paid_at` DATETIME(3) NULL,
    `refund_amount` INTEGER NULL,
    `refund_amount_base` INTEGER NULL,
    `refund_remark` VARCHAR(200) NULL,
    `refunded_at` DATETIME(3) NULL,
    `reject_reason` VARCHAR(200) NULL,
    `cancel_reason` VARCHAR(200) NULL,
    `cancelled_by` ENUM('USER', 'ADMIN', 'SYSTEM') NULL,
    `remark` VARCHAR(500) NULL,
    `admin_remark` VARCHAR(500) NULL,
    `locale` VARCHAR(10) NOT NULL,
    `submitted_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `registrations_no_key`(`no`),
    UNIQUE INDEX `registrations_active_key_key`(`active_key`),
    UNIQUE INDEX `registrations_team_active_key_key`(`team_active_key`),
    INDEX `registrations_target_type_target_id_status_idx`(`target_type`, `target_id`, `status`),
    INDEX `registrations_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `registrations_status_payment_deadline_at_idx`(`status`, `payment_deadline_at`),
    INDEX `registrations_paid_at_idx`(`paid_at`),
    INDEX `registrations_refunded_at_idx`(`refunded_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `banners` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `position` ENUM('HOME_HERO') NOT NULL,
    `title` JSON NOT NULL,
    `subtitle` JSON NULL,
    `image_pc` JSON NOT NULL,
    `image_mobile` JSON NOT NULL,
    `link_type` ENUM('NONE', 'EVENT', 'ARTICLE', 'PRODUCT', 'WORK', 'PAGE', 'URL') NOT NULL,
    `link_target` VARCHAR(500) NULL,
    `open_in_new_tab` BOOLEAN NOT NULL,
    `start_at` DATETIME(3) NULL,
    `end_at` DATETIME(3) NULL,
    `enabled` BOOLEAN NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `partners` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `name` JSON NOT NULL,
    `logo_file_id` CHAR(26) NOT NULL,
    `url` VARCHAR(500) NULL,
    `enabled` BOOLEAN NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `article_categories` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `channel` ENUM('NEWS', 'LEARNING') NOT NULL,
    `name` JSON NOT NULL,
    `customer_service_scene` ENUM('GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP') NOT NULL,
    `show_auto_reply` BOOLEAN NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `articles` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `slug` VARCHAR(80) NOT NULL,
    `category_code` VARCHAR(30) NOT NULL,
    `title` JSON NOT NULL,
    `summary` JSON NOT NULL,
    `cover_file_id` CHAR(26) NULL,
    `content` JSON NOT NULL,
    `author` VARCHAR(50) NULL,
    `tags` JSON NOT NULL,
    `pinned` BOOLEAN NOT NULL,
    `activity` JSON NULL,
    `status` ENUM('DRAFT', 'SCHEDULED', 'PUBLISHED', 'OFFLINE') NOT NULL,
    `scheduled_at` DATETIME(3) NULL,
    `published_at` DATETIME(3) NULL,
    `view_count` INTEGER NOT NULL DEFAULT 0,
    `seo` JSON NOT NULL,

    UNIQUE INDEX `articles_slug_key`(`slug`),
    INDEX `articles_category_code_status_pinned_published_at_idx`(`category_code`, `status`, `pinned`, `published_at`),
    INDEX `articles_status_scheduled_at_idx`(`status`, `scheduled_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pages` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `key` VARCHAR(40) NOT NULL,
    `title` JSON NOT NULL,
    `content` JSON NOT NULL,
    `requires_consent` BOOLEAN NOT NULL,
    `current_version` INTEGER NOT NULL DEFAULT 0,
    `published_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `translation_meta` JSON NULL,
    `updated_by` CHAR(26) NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `page_versions` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `page_key` VARCHAR(40) NOT NULL,
    `version_no` INTEGER NOT NULL,
    `title` JSON NOT NULL,
    `content` JSON NOT NULL,
    `change_note` VARCHAR(200) NULL,
    `require_reconsent` BOOLEAN NOT NULL,
    `published_at` DATETIME(3) NOT NULL,
    `published_by` CHAR(26) NOT NULL,

    UNIQUE INDEX `page_versions_page_key_version_no_key`(`page_key`, `version_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `about_stats` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `label` JSON NOT NULL,
    `value` VARCHAR(20) NOT NULL,
    `enabled` BOOLEAN NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bases` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `slug` VARCHAR(80) NOT NULL,
    `name` JSON NOT NULL,
    `region` JSON NOT NULL,
    `cover_file_id` CHAR(26) NOT NULL,
    `gallery` JSON NOT NULL,
    `summary` JSON NOT NULL,
    `content` JSON NOT NULL,
    `address` JSON NOT NULL,
    `lat` DECIMAL(9, 6) NULL,
    `lng` DECIMAL(9, 6) NULL,
    `status` ENUM('DRAFT', 'PUBLISHED') NOT NULL,

    UNIQUE INDEX `bases_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `leaders` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `name` JSON NOT NULL,
    `avatar_file_id` CHAR(26) NULL,
    `country` CHAR(2) NOT NULL,
    `position` ENUM('PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY_GENERAL', 'DEPUTY_SECRETARY_GENERAL', 'COUNCIL', 'OTHER') NOT NULL,
    `position_label` JSON NULL,
    `bio` JSON NULL,
    `enabled` BOOLEAN NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expert_specialties` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `experts` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `name` JSON NOT NULL,
    `photo_file_id` CHAR(26) NOT NULL,
    `country` CHAR(2) NOT NULL,
    `city` JSON NOT NULL,
    `lat` DECIMAL(9, 6) NULL,
    `lng` DECIMAL(9, 6) NULL,
    `specialties` JSON NOT NULL,
    `title` JSON NOT NULL,
    `bio` JSON NULL,
    `featured` BOOLEAN NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED') NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_services` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `name` JSON NOT NULL,
    `avatar_file_id` CHAR(26) NULL,
    `phone` VARCHAR(30) NULL,
    `wechat_id` VARCHAR(50) NULL,
    `wechat_qr_file_id` CHAR(26) NULL,
    `email` VARCHAR(254) NULL,
    `languages` JSON NOT NULL,
    `scenes` JSON NOT NULL,
    `working_hours` JSON NOT NULL,
    `auto_reply` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `messages` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `category` ENUM('GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP', 'OTHER') NOT NULL,
    `subject` VARCHAR(100) NOT NULL,
    `content` TEXT NOT NULL,
    `contact_name` VARCHAR(50) NULL,
    `contact_phone` VARCHAR(30) NULL,
    `contact_email` VARCHAR(254) NULL,
    `related_type` ENUM('EVENT', 'ARTICLE', 'PRODUCT', 'ORDER', 'REGISTRATION') NULL,
    `related_id` CHAR(26) NULL,
    `status` ENUM('PENDING', 'REPLIED', 'CLOSED') NOT NULL,
    `reply` TEXT NULL,
    `replied_by` CHAR(26) NULL,
    `replied_at` DATETIME(3) NULL,
    `locale` VARCHAR(10) NOT NULL,

    INDEX `messages_status_created_at_idx`(`status`, `created_at`),
    INDEX `messages_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `newsletter_subscribers` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `locale` VARCHAR(10) NOT NULL,
    `status` ENUM('PENDING', 'ACTIVE', 'UNSUBSCRIBED') NOT NULL,
    `confirm_token_hash` CHAR(64) NULL,
    `unsubscribe_token` CHAR(32) NOT NULL,
    `source` VARCHAR(50) NULL,
    `user_id` CHAR(26) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `unsubscribed_at` DATETIME(3) NULL,

    UNIQUE INDEX `newsletter_subscribers_email_key`(`email`),
    UNIQUE INDEX `newsletter_subscribers_unsubscribe_token_key`(`unsubscribe_token`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_templates` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `key` VARCHAR(60) NOT NULL,
    `channel` ENUM('SMS', 'EMAIL', 'INBOX') NOT NULL,
    `locale` VARCHAR(10) NOT NULL,
    `subject` VARCHAR(200) NULL,
    `body` TEXT NOT NULL,
    `provider_template_code` VARCHAR(50) NULL,
    `enabled` BOOLEAN NOT NULL,

    UNIQUE INDEX `notification_templates_key_channel_locale_key`(`key`, `channel`, `locale`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `key` VARCHAR(60) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `body` TEXT NOT NULL,
    `link` VARCHAR(500) NULL,
    `data` JSON NULL,
    `read_at` DATETIME(3) NULL,

    INDEX `notifications_user_id_read_at_created_at_idx`(`user_id`, `read_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_deliveries` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `key` VARCHAR(60) NOT NULL,
    `channel` ENUM('SMS', 'EMAIL') NOT NULL,
    `locale` VARCHAR(10) NOT NULL,
    `user_id` CHAR(26) NULL,
    `to_masked` VARCHAR(64) NOT NULL,
    `to_hash` CHAR(64) NOT NULL,
    `status` ENUM('QUEUED', 'SENT', 'FAILED') NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `error` VARCHAR(500) NULL,
    `provider_message_id` VARCHAR(100) NULL,
    `sent_at` DATETIME(3) NULL,

    INDEX `notification_deliveries_status_created_at_idx`(`status`, `created_at`),
    INDEX `notification_deliveries_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_categories` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `slug` VARCHAR(80) NOT NULL,
    `name` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL,

    UNIQUE INDEX `product_categories_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `slug` VARCHAR(80) NOT NULL,
    `category_id` CHAR(26) NOT NULL,
    `name` JSON NOT NULL,
    `subtitle` JSON NULL,
    `images` JSON NOT NULL,
    `description` JSON NOT NULL,
    `badges` JSON NOT NULL,
    `specs` JSON NOT NULL,
    `status` ENUM('DRAFT', 'ON_SALE', 'OFF_SALE') NOT NULL,
    `min_price_base` INTEGER NOT NULL,
    `sales_count` INTEGER NOT NULL DEFAULT 0,
    `seo` JSON NOT NULL,

    UNIQUE INDEX `products_slug_key`(`slug`),
    INDEX `products_category_id_status_sort_idx`(`category_id`, `status`, `sort`),
    INDEX `products_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_skus` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `product_id` CHAR(26) NOT NULL,
    `sku_code` VARCHAR(50) NOT NULL,
    `spec_values` JSON NOT NULL,
    `spec_key` VARCHAR(200) NOT NULL,
    `price_base` INTEGER NOT NULL,
    `price_overrides` INTEGER NOT NULL,
    `stock` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `product_skus_sku_code_key`(`sku_code`),
    UNIQUE INDEX `product_skus_product_id_spec_key_key`(`product_id`, `spec_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_logs` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sku_id` CHAR(26) NOT NULL,
    `delta` INTEGER NOT NULL,
    `stock_after` INTEGER NOT NULL,
    `reason` ENUM('ADMIN_ADJUST', 'ORDER_CONFIRM', 'ORDER_CANCEL', 'ORDER_REFUND_RESTOCK') NOT NULL,
    `ref_type` VARCHAR(20) NULL,
    `ref_id` CHAR(26) NULL,
    `admin_id` CHAR(26) NULL,
    `remark` VARCHAR(200) NULL,

    INDEX `inventory_logs_sku_id_created_at_idx`(`sku_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `orders` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `order_no` VARCHAR(20) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `status` ENUM('PENDING_CONFIRM', 'AWAITING_PAYMENT', 'PAID', 'SHIPPED', 'COMPLETED', 'CANCELLED', 'REFUNDED') NOT NULL,
    `subtotal_base` INTEGER NOT NULL,
    `shipping_fee_base` INTEGER NOT NULL,
    `discount_base` INTEGER NOT NULL,
    `total_base` INTEGER NOT NULL,
    `display_currency` CHAR(3) NOT NULL,
    `display_total` INTEGER NOT NULL,
    `rate_snapshot_id` CHAR(26) NOT NULL,
    `contact` JSON NOT NULL,
    `shipping` JSON NOT NULL,
    `buyer_remark` VARCHAR(500) NULL,
    `stock_locked` BOOLEAN NOT NULL,
    `confirmed_at` DATETIME(3) NULL,
    `payment_deadline_at` DATETIME(3) NULL,
    `payment_reminded_at` DATETIME(3) NULL,
    `payment_method` ENUM('OFFLINE_WECHAT', 'OFFLINE_ALIPAY', 'BANK_TRANSFER', 'CASH', 'PAYPAL_MANUAL', 'OTHER', 'WECHAT_PAY', 'ALIPAY', 'PAYPAL') NULL,
    `paid_amount` INTEGER NULL,
    `paid_amount_base` INTEGER NULL,
    `paid_currency` CHAR(3) NULL,
    `paid_at` DATETIME(3) NULL,
    `payment_remark` VARCHAR(200) NULL,
    `shipping_carrier` VARCHAR(50) NULL,
    `tracking_no` VARCHAR(50) NULL,
    `shipped_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `cancel_reason` VARCHAR(200) NULL,
    `cancelled_by` ENUM('USER', 'ADMIN', 'SYSTEM') NULL,
    `refund_amount` INTEGER NULL,
    `refund_amount_base` INTEGER NULL,
    `refunded_at` DATETIME(3) NULL,
    `refund_remark` VARCHAR(200) NULL,
    `restocked` BOOLEAN NOT NULL,
    `admin_remark` VARCHAR(500) NULL,
    `locale` VARCHAR(10) NOT NULL,

    UNIQUE INDEX `orders_order_no_key`(`order_no`),
    INDEX `orders_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `orders_status_created_at_idx`(`status`, `created_at`),
    INDEX `orders_paid_at_idx`(`paid_at`),
    INDEX `orders_refunded_at_idx`(`refunded_at`),
    INDEX `orders_status_payment_deadline_at_idx`(`status`, `payment_deadline_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_items` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `order_id` CHAR(26) NOT NULL,
    `product_id` CHAR(26) NOT NULL,
    `sku_id` CHAR(26) NOT NULL,
    `product_name` JSON NOT NULL,
    `spec_text` JSON NOT NULL,
    `image_file_id` CHAR(26) NULL,
    `unit_price_base` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL,
    `subtotal_base` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teams` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `slug` VARCHAR(80) NOT NULL,
    `name` JSON NOT NULL,
    `logo_file_id` CHAR(26) NULL,
    `country` CHAR(2) NOT NULL,
    `city` JSON NOT NULL,
    `type` ENUM('SCHOOL', 'COMMUNITY', 'PROFESSIONAL', 'OTHER') NOT NULL,
    `founded_year` INTEGER NULL,
    `intro` JSON NULL,
    `website` VARCHAR(500) NULL,
    `socials` JSON NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED') NOT NULL,

    UNIQUE INDEX `teams_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `works` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `title` JSON NOT NULL,
    `team_id` CHAR(26) NULL,
    `event_id` CHAR(26) NULL,
    `season_id` CHAR(26) NOT NULL,
    `description` JSON NULL,
    `cover_file_id` CHAR(26) NULL,
    `video` JSON NOT NULL,
    `like_count` INTEGER NOT NULL DEFAULT 0,
    `favorite_count` INTEGER NOT NULL DEFAULT 0,
    `view_count` INTEGER NOT NULL DEFAULT 0,
    `featured` BOOLEAN NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'OFFLINE') NOT NULL,
    `published_at` DATETIME(3) NULL,

    INDEX `works_season_id_status_published_at_idx`(`season_id`, `status`, `published_at`),
    INDEX `works_event_id_idx`(`event_id`),
    INDEX `works_team_id_idx`(`team_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_likes` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `work_id` CHAR(26) NOT NULL,

    PRIMARY KEY (`user_id`, `work_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `favorites` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `target_type` ENUM('WORK') NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,

    PRIMARY KEY (`user_id`, `target_type`, `target_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vote_campaigns` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `version` INTEGER NOT NULL DEFAULT 0,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `translation_meta` JSON NULL,
    `title` JSON NOT NULL,
    `description` JSON NULL,
    `season_id` CHAR(26) NULL,
    `cover_file_id` CHAR(26) NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `rules` JSON NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'CANCELLED') NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vote_items` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `campaign_id` CHAR(26) NOT NULL,
    `work_id` CHAR(26) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `vote_count` INTEGER NOT NULL DEFAULT 0,
    `flagged_count` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `vote_items_campaign_id_work_id_key`(`campaign_id`, `work_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vote_records` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `campaign_id` CHAR(26) NOT NULL,
    `item_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `vote_date` DATE NOT NULL,
    `ip` VARCHAR(45) NULL,
    `device_id` VARCHAR(64) NULL,
    `ua` VARCHAR(255) NULL,
    `status` ENUM('VALID', 'FLAGGED', 'INVALIDATED') NOT NULL,
    `flag_reason` VARCHAR(100) NULL,
    `reviewed_by` CHAR(26) NULL,
    `reviewed_at` DATETIME(3) NULL,

    INDEX `vote_records_campaign_id_user_id_vote_date_idx`(`campaign_id`, `user_id`, `vote_date`),
    INDEX `vote_records_campaign_id_ip_vote_date_idx`(`campaign_id`, `ip`, `vote_date`),
    INDEX `vote_records_campaign_id_device_id_vote_date_idx`(`campaign_id`, `device_id`, `vote_date`),
    INDEX `vote_records_campaign_id_status_idx`(`campaign_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vote_daily_counters` (
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `total` INTEGER NOT NULL DEFAULT 0,
    `per_item` JSON NOT NULL,
    `campaign_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `vote_date` DATE NOT NULL,

    PRIMARY KEY (`campaign_id`, `user_id`, `vote_date`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `event_results` (
    `id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `event_id` CHAR(26) NOT NULL,
    `division_code` VARCHAR(30) NULL,
    `team_id` CHAR(26) NOT NULL,
    `place` INTEGER NOT NULL,
    `total_score` DECIMAL(6, 3) NOT NULL,
    `captions` JSON NOT NULL,
    `published` BOOLEAN NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `event_results_event_id_division_code_team_id_key`(`event_id`, `division_code`, `team_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `admin_roles` ADD CONSTRAINT `admin_roles_admin_id_fkey` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_roles` ADD CONSTRAINT `admin_roles_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

