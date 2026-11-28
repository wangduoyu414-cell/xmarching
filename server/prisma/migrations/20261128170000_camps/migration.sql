CREATE TABLE `camps` (
  `id` CHAR(26) NOT NULL, `title` VARCHAR(200) NOT NULL, `section_code` VARCHAR(64) NOT NULL,
  `level` VARCHAR(2) NOT NULL, `term` VARCHAR(200) NOT NULL, `head_teacher_id` CHAR(26) NOT NULL,
  `capacity` INTEGER NOT NULL, `space_id` CHAR(26) NULL, `start_at` DATETIME(3) NOT NULL,
  `end_at` DATETIME(3) NOT NULL, `status` VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
  `version` INTEGER NOT NULL DEFAULT 1, `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`), INDEX `camps_status_section_code_level_start_at_idx` (`status`,`section_code`,`level`,`start_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `camp_enrollments` (
  `id` CHAR(26) NOT NULL, `camp_id` CHAR(26) NOT NULL, `user_id` CHAR(26) NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'ENROLLED', `version` INTEGER NOT NULL DEFAULT 1,
  `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`), UNIQUE INDEX `camp_enrollments_camp_id_user_id_key` (`camp_id`,`user_id`),
  INDEX `camp_enrollments_user_id_status_idx` (`user_id`,`status`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `challenges` (
  `id` CHAR(26) NOT NULL, `title` VARCHAR(200) NOT NULL, `kind` VARCHAR(16) NOT NULL,
  `rules` TEXT NOT NULL, `scope_type` VARCHAR(16) NOT NULL, `scope_id` VARCHAR(26) NOT NULL,
  `section_code` VARCHAR(64) NULL, `start_at` DATETIME(3) NOT NULL, `end_at` DATETIME(3) NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'DRAFT', `version` INTEGER NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`), INDEX `challenges_scope_type_scope_id_status_start_at_idx` (`scope_type`,`scope_id`,`status`,`start_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
