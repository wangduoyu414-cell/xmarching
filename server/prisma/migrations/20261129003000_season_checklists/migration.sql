CREATE TABLE `checklist_templates` (
 `id` CHAR(26) NOT NULL, `item_key` VARCHAR(200) NOT NULL, `title` VARCHAR(200) NOT NULL,
 `category_code` VARCHAR(64) NULL, `lead_days` INTEGER NOT NULL, `depends_on` JSON NOT NULL,
 `card_ids` JSON NOT NULL, `enabled` BOOLEAN NOT NULL DEFAULT false, `version` INTEGER NOT NULL DEFAULT 1,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`), UNIQUE INDEX `checklist_templates_item_key_key` (`item_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `season_checklists` (
 `id` CHAR(26) NOT NULL, `team_id` CHAR(26) NOT NULL, `event_id` CHAR(26) NOT NULL,
 `event_date` DATE NOT NULL, `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (`id`), UNIQUE INDEX `season_checklists_team_id_event_id_key` (`team_id`,`event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `season_checklist_items` (
 `id` CHAR(26) NOT NULL, `checklist_id` CHAR(26) NOT NULL, `item_key` VARCHAR(200) NOT NULL,
 `title` VARCHAR(200) NOT NULL, `category_code` VARCHAR(64) NULL, `depends_on` JSON NOT NULL,
 `card_ids` JSON NOT NULL, `due_date` DATE NOT NULL, `status` VARCHAR(20) NOT NULL DEFAULT 'TODO',
 `assignee_user_id` CHAR(26) NULL, `request_id` CHAR(26) NULL, `reminded_at` DATETIME(3) NULL,
 `version` INTEGER NOT NULL DEFAULT 1, `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`), UNIQUE INDEX `season_checklist_items_checklist_id_item_key_key` (`checklist_id`,`item_key`),
 UNIQUE INDEX `season_checklist_items_request_id_key` (`request_id`),
 INDEX `season_checklist_items_status_due_date_reminded_at_idx` (`status`,`due_date`,`reminded_at`),
 INDEX `season_checklist_items_assignee_user_id_idx` (`assignee_user_id`),
 CONSTRAINT `season_checklist_items_checklist_id_fkey` FOREIGN KEY (`checklist_id`) REFERENCES `season_checklists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
