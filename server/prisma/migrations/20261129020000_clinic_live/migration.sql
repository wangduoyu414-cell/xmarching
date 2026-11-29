-- AlterTable
ALTER TABLE `clinic_sessions` ADD COLUMN `live_session_id` CHAR(26) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `clinic_sessions_live_session_id_key` ON `clinic_sessions`(`live_session_id`);
