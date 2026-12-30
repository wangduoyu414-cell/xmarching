CREATE TABLE `news_grants` (
  `id` CHAR(26) NOT NULL,
  `admin_id` CHAR(26) NOT NULL,
  `family_id` CHAR(26) NOT NULL,
  `client_id` VARCHAR(64) NOT NULL,
  `article_ids` JSON NOT NULL,
  `code_hash` CHAR(64) NULL,
  `verifier_challenge` CHAR(43) NULL,
  `redirect_uri` VARCHAR(120) NULL,
  `access_hash` CHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `expires_at` DATETIME(3) NOT NULL,
  `revoked_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `news_grants_code_hash_key` (`code_hash`),
  UNIQUE INDEX `news_grants_access_hash_key` (`access_hash`),
  INDEX `news_grants_admin_id_expires_at_idx` (`admin_id`,`expires_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
