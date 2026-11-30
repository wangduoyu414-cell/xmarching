CREATE TABLE `live_recordings` (
  `session_id` CHAR(26) NOT NULL,
  `host_ids` JSON NOT NULL,
  `task_id` VARCHAR(200) NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'STARTING',
  `error_code` VARCHAR(100) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `live_recordings_task_id_key`(`task_id`),
  PRIMARY KEY (`session_id`),
  CONSTRAINT `live_recordings_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `live_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `live_recording_parts` (
  `id` CHAR(26) NOT NULL,
  `session_id` CHAR(26) NOT NULL,
  `sort` INTEGER NOT NULL,
  `storage_key` VARCHAR(512) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  `source_cipher` TEXT NULL,
  `job_id` VARCHAR(200) NULL,
  `video_id` VARCHAR(200) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `live_recording_parts_session_id_sort_key`(`session_id`, `sort`),
  PRIMARY KEY (`id`),
  CONSTRAINT `live_recording_parts_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `live_recordings`(`session_id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
