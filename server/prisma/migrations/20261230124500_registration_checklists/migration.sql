CREATE TABLE `registration_checklist_tasks` (
 `registration_id` CHAR(26) NOT NULL,
 `team_id` CHAR(26) NOT NULL,
 `event_id` CHAR(26) NOT NULL,
 `templates` JSON NOT NULL,
 `status` VARCHAR(12) NOT NULL,
 `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`registration_id`),
 INDEX `registration_checklist_tasks_status_updated_at_idx` (`status`, `updated_at`),
 CONSTRAINT `registration_checklist_tasks_registration_id_fkey` FOREIGN KEY (`registration_id`) REFERENCES `registrations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
