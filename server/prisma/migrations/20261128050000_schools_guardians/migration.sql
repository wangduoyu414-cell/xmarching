-- AlterTable
ALTER TABLE `school_affiliations` ADD COLUMN `reviewed_at` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `team_members` ADD COLUMN `rejoin_requires_approval` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `school_requests` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `region_code` VARCHAR(32) NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `note` TEXT NULL,
    `requested_by` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `reviewed_by` CHAR(26) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `review_reason` TEXT NULL,
    `merged_school_id` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `school_requests_region_code_status_idx`(`region_code`, `status`),
    INDEX `school_requests_requested_by_status_idx`(`requested_by`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `team_invites` (
    `id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `max_uses` INTEGER NOT NULL,
    `used_count` INTEGER NOT NULL DEFAULT 0,
    `auto_confirm` BOOLEAN NOT NULL DEFAULT true,
    `created_by` CHAR(26) NOT NULL,
    `creator_type` VARCHAR(10) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `team_invites_code_key`(`code`),
    INDEX `team_invites_team_id_status_idx`(`team_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `team_invite_uses` (
    `invite_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `member_id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `team_invite_uses_user_id_idx`(`user_id`),
    PRIMARY KEY (`invite_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `guardian_invitations` (
    `id` CHAR(26) NOT NULL,
    `issuer_user_id` CHAR(26) NOT NULL,
    `invitee_role` VARCHAR(15) NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `guardian_invitations_code_hash_key`(`code_hash`),
    INDEX `guardian_invitations_issuer_user_id_expires_at_idx`(`issuer_user_id`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `guardian_requests` (
    `id` CHAR(26) NOT NULL,
    `child_user_id` CHAR(26) NOT NULL,
    `guardian_user_id` CHAR(26) NOT NULL,
    `binding_id` CHAR(26) NOT NULL,
    `responder_user_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `target_id` CHAR(26) NULL,
    `summary` VARCHAR(200) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `expires_at` DATETIME(3) NOT NULL,
    `decided_at` DATETIME(3) NULL,
    `reason` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `guardian_requests_guardian_user_id_status_idx`(`guardian_user_id`, `status`),
    INDEX `guardian_requests_child_user_id_kind_status_idx`(`child_user_id`, `kind`, `status`),
    INDEX `guardian_requests_binding_id_status_idx`(`binding_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Operational defaults are configurable; existing operator values are retained.
INSERT IGNORE INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,description) VALUES ('school.inviteDefaults','入团邀请码默认期限与名额','schools','OBJECT','[]','["PLATFORM"]','OBJECT_STRICT','{"kind": "OBJECT", "fields": [{"key": "validityHours", "value": "168"}, {"key": "maxUses", "value": "200"}]}','{"kind": "OBJECT", "fields": [{"key": "validityHours", "value": "168"}, {"key": "maxUses", "value": "200"}]}','入团邀请码默认期限与名额');
INSERT IGNORE INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,description) VALUES ('guardian.requests','监护邀请与同意请求期限','schools','OBJECT','[]','["PLATFORM"]','OBJECT_STRICT','{"kind": "OBJECT", "fields": [{"key": "invitationMinutes", "value": "15"}, {"key": "requestHours", "value": "168"}, {"key": "maxGuardians", "value": "2"}]}','{"kind": "OBJECT", "fields": [{"key": "invitationMinutes", "value": "15"}, {"key": "requestHours", "value": "168"}, {"key": "maxGuardians", "value": "2"}]}','监护邀请与同意请求期限');
