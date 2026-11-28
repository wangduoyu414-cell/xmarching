-- AlterTable
ALTER TABLE `files` MODIFY `purpose` ENUM('YEARBOOK_COVER', 'VERIFICATION_EVIDENCE', 'AVATAR', 'REGISTRATION_ATTACHMENT', 'CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE', 'DOCUMENT', 'RESULT_IMPORT', 'REGISTRATION_DOCUMENT', 'SHARE_POSTER') NOT NULL;

-- CreateTable
CREATE TABLE `annual_reviews` (
    `id` CHAR(26) NOT NULL,
    `subject_type` VARCHAR(10) NOT NULL,
    `subject_id` CHAR(26) NOT NULL,
    `year` INTEGER NOT NULL,
    `data` JSON NOT NULL,
    `caption` VARCHAR(240) NULL,
    `cover_file_id` CHAR(26) NULL,
    `share_file_id` CHAR(26) NULL,
    `generated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `annual_reviews_year_subject_type_idx`(`year`, `subject_type`),
    UNIQUE INDEX `annual_reviews_subject_type_subject_id_year_key`(`subject_type`, `subject_id`, `year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `yearbooks` (
    `year` INTEGER NOT NULL,
    `entries` JSON NOT NULL,
    `published_at` DATETIME(3) NULL,
    `updated_by` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

UPDATE site_settings SET value=JSON_INSERT(value,'$.YEARBOOK_COVER',JSON_OBJECT('mime',JSON_ARRAY('image/jpeg','image/png','image/webp'),'maxBytes',10485760,'bucket','PUBLIC')), version=version+1 WHERE `key`='upload.limits' AND JSON_CONTAINS_PATH(value,'one','$.YEARBOOK_COVER')=0;
