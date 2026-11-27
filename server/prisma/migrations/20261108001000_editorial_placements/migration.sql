ALTER TABLE editorial_relations
  ADD COLUMN owner_source VARCHAR(48) NULL,
  ADD COLUMN target_source VARCHAR(48) NULL;
CREATE TABLE marketing_signals (
  code VARCHAR(48) NOT NULL, instance_id CHAR(36) NOT NULL, kind VARCHAR(16) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (code, instance_id, kind),
  INDEX marketing_signals_code_created_at_idx (code,created_at),
  CONSTRAINT marketing_signals_source_fk FOREIGN KEY (code) REFERENCES marketing_sources(code)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
