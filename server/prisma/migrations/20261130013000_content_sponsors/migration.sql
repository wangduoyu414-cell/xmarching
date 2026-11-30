CREATE TABLE content_sponsors (
 id CHAR(26) NOT NULL PRIMARY KEY, target_type VARCHAR(20) NOT NULL, target_id VARCHAR(26) NOT NULL,
 org_id CHAR(26) NULL, version INT NOT NULL DEFAULT 1,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),updated_at DATETIME(3) NOT NULL,
 UNIQUE INDEX content_sponsors_target_type_target_id_key(target_type,target_id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
