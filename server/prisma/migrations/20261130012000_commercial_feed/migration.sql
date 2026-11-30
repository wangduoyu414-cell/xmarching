CREATE TABLE commercial_browses (
 id CHAR(26) NOT NULL PRIMARY KEY, user_id CHAR(26) NOT NULL, context VARCHAR(250) NOT NULL,
 season_year INT NOT NULL, organic_count INT NOT NULL DEFAULT 0, since_commercial INT NOT NULL DEFAULT 0,
 offered_count INT NOT NULL DEFAULT 0, next_cursor TEXT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), expires_at DATETIME(3) NOT NULL,
 INDEX commercial_browses_user_id_season_year_created_at_idx(user_id,season_year,created_at)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE commercial_deliveries (
 id CHAR(26) NOT NULL PRIMARY KEY, browse_id CHAR(26) NOT NULL, user_id CHAR(26) NOT NULL,
 org_id CHAR(26) NOT NULL, post_id CHAR(26) NOT NULL, day CHAR(10) NOT NULL,
 offered_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), shown_at DATETIME(3) NULL,
 feedback VARCHAR(20) NULL, feedback_at DATETIME(3) NULL,
 UNIQUE INDEX commercial_deliveries_user_id_org_id_day_key(user_id,org_id,day),
 INDEX commercial_deliveries_post_id_shown_at_idx(post_id,shown_at),
 INDEX commercial_deliveries_browse_id_idx(browse_id),
 INDEX commercial_deliveries_user_id_feedback_at_idx(user_id,feedback_at)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
INSERT IGNORE INTO feature_flags (`key`,enabled,version,updated_at)
VALUES ('commercial',false,1,NOW(3));
