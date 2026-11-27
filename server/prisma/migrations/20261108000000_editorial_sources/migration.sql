ALTER TABLE registrations ADD COLUMN source_code VARCHAR(48) NULL;
ALTER TABLE orders ADD COLUMN source_code VARCHAR(48) NULL;
ALTER TABLE messages ADD COLUMN source_code VARCHAR(48) NULL;
ALTER TABLE inventory_logs ADD COLUMN adjustment_key CHAR(36) NULL,
  ADD UNIQUE INDEX inventory_logs_sku_id_admin_id_adjustment_key_key (sku_id, admin_id, adjustment_key);
CREATE TABLE editorial_relations (
  id CHAR(26) NOT NULL PRIMARY KEY, owner_type VARCHAR(16) NOT NULL, owner_id CHAR(26) NOT NULL,
  target_type VARCHAR(16) NOT NULL, target_id CHAR(26) NOT NULL, evidence VARCHAR(500) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE, sort INTEGER NOT NULL DEFAULT 0,
  start_at DATETIME(3) NULL, end_at DATETIME(3) NULL, version INTEGER NOT NULL DEFAULT 1,
  updated_by CHAR(26) NOT NULL, updated_at DATETIME(3) NOT NULL,
  UNIQUE INDEX editorial_relations_owner_type_owner_id_target_type_target_i_key (owner_type, owner_id, target_type, target_id),
  INDEX editorial_relations_target_type_target_id_enabled_idx (target_type, target_id, enabled)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE marketing_sources (
  code VARCHAR(48) NOT NULL PRIMARY KEY, name VARCHAR(120) NOT NULL, channel VARCHAR(60) NOT NULL,
  target_type VARCHAR(16) NOT NULL, target_id CHAR(26) NOT NULL, enabled BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 1, updated_by CHAR(26) NOT NULL, updated_at DATETIME(3) NOT NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE marketing_visits (
  token_hash CHAR(64) NOT NULL PRIMARY KEY, code VARCHAR(48) NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX marketing_visits_code_created_at_idx (code, created_at),
  CONSTRAINT marketing_visits_source_fk FOREIGN KEY (code) REFERENCES marketing_sources(code)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
