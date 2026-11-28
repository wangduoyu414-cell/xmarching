-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('GEAR_MODEL_3D', 'COMMUNITY_IMAGE', 'HOMEWORK_MEDIA', 'HOMEWORK_FEEDBACK', 'YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `gear_categories` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `parent_code` VARCHAR(64) NULL,
    `section_code` VARCHAR(64) NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `gear_categories_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gear_models` (
    `id` CHAR(26) NOT NULL,
    `slug` VARCHAR(200) NOT NULL,
    `name` JSON NOT NULL,
    `brand_org_id` CHAR(26) NULL,
    `category_code` VARCHAR(64) NOT NULL,
    `section_code` VARCHAR(64) NULL,
    `specs` JSON NOT NULL,
    `image_file_ids` JSON NOT NULL,
    `model3d_file_id` CHAR(26) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `merged_into_id` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `gear_models_slug_key`(`slug`),
    INDEX `gear_models_category_code_status_idx`(`category_code`, `status`),
    INDEX `gear_models_brand_org_id_status_idx`(`brand_org_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `team_gear` (
    `id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `gear_model_id` CHAR(26) NOT NULL,
    `section_code` VARCHAR(64) NOT NULL DEFAULT '',
    `since_year` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'IN_USE',
    `source` VARCHAR(10) NOT NULL,
    `deal_id` CHAR(26) NULL,
    `verified` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `team_gear_gear_model_id_status_idx`(`gear_model_id`, `status`),
    UNIQUE INDEX `team_gear_team_id_gear_model_id_section_code_key`(`team_id`, `gear_model_id`, `section_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gear_organizations` (
    `id` CHAR(26) NOT NULL,
    `gear_model_id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `role` VARCHAR(16) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `gear_organizations_org_id_idx`(`org_id`),
    UNIQUE INDEX `gear_organizations_gear_model_id_org_id_role_key`(`gear_model_id`, `org_id`, `role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `gear_models` ADD CONSTRAINT `gear_models_category_code_fkey` FOREIGN KEY (`category_code`) REFERENCES `gear_categories`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_gear` ADD CONSTRAINT `team_gear_team_id_fkey` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_gear` ADD CONSTRAINT `team_gear_gear_model_id_fkey` FOREIGN KEY (`gear_model_id`) REFERENCES `gear_models`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gear_organizations` ADD CONSTRAINT `gear_organizations_gear_model_id_fkey` FOREIGN KEY (`gear_model_id`) REFERENCES `gear_models`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gear_organizations` ADD CONSTRAINT `gear_organizations_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve operator upload limits; add the new purpose only.
UPDATE site_settings SET value=JSON_INSERT(value,'$.GEAR_MODEL_3D',JSON_OBJECT('mime',JSON_ARRAY('model/gltf-binary'),'maxBytes',20971520,'bucket','PUBLIC')),version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.GEAR_MODEL_3D')=0;
