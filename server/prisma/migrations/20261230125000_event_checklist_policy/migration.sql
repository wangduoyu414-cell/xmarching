CREATE TABLE `event_checklist_policies` (
 `event_id` CHAR(26) NOT NULL,
 `enabled` BOOLEAN NOT NULL,
 `version` INTEGER NOT NULL,
 PRIMARY KEY (`event_id`),
 CONSTRAINT `event_checklist_policies_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `events` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
