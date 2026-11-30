CREATE TABLE content_safety_tasks (
 id CHAR(64) NOT NULL PRIMARY KEY, kind VARCHAR(10) NOT NULL, service VARCHAR(64) NOT NULL, file_id CHAR(26), status VARCHAR(16) NOT NULL,
 vendor_task_id VARCHAR(255), verdict VARCHAR(10) NOT NULL, reason VARCHAR(64) NOT NULL, expires_at DATETIME(3) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL,
 INDEX content_safety_tasks_expires_at_idx(expires_at), INDEX content_safety_tasks_file_id_idx(file_id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
