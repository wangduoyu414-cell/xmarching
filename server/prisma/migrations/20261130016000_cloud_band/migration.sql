ALTER TABLE files MODIFY purpose ENUM('CLOUD_BAND_MEDIA','MARKET_ASSET','ASSESSMENT_AUDIO','IM_MEDIA','MATCHING_ATTACHMENT','OPPORTUNITY_ATTACHMENT','ORG_PRODUCT_IMAGE','ORG_INVOICE','GEAR_MODEL_3D','COMMUNITY_IMAGE','HOMEWORK_MEDIA','HOMEWORK_FEEDBACK','YEARBOOK_COVER','VERIFICATION_EVIDENCE','AVATAR','REGISTRATION_ATTACHMENT','CONTENT_IMAGE','BANNER_IMAGE','QR_CODE','DOCUMENT','RESULT_IMPORT','REGISTRATION_DOCUMENT','SHARE_POSTER') NOT NULL;
INSERT IGNORE INTO feature_flags (`key`, enabled, version, updated_at) VALUES ('cloudBand', false, 1, CURRENT_TIMESTAMP(3));
UPDATE site_settings SET value=JSON_SET(value,'$.CLOUD_BAND_MEDIA',JSON_OBJECT('mime',JSON_ARRAY('video/mp4','video/quicktime','video/webm','audio/mpeg','audio/mp4','audio/x-m4a','audio/aac','audio/webm','audio/wav'),'maxBytes',31457280,'bucket','PRIVATE')),version=version+1
WHERE `key`='upload.limits' AND JSON_EXTRACT(value,'$.CLOUD_BAND_MEDIA') IS NULL;
CREATE TABLE cloud_band_tracks (
 id CHAR(26) NOT NULL PRIMARY KEY, challenge_id CHAR(26) NOT NULL, user_id CHAR(26) NOT NULL, file_id CHAR(26) NOT NULL,
 note VARCHAR(200) NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'SUBMITTED', offset_ms INTEGER NOT NULL DEFAULT 0, gain DOUBLE NOT NULL DEFAULT 1,
 retain_until DATETIME(3) NOT NULL, version INTEGER NOT NULL DEFAULT 1, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL,
 UNIQUE INDEX cloud_band_tracks_file_id_key(file_id), INDEX cloud_band_tracks_challenge_id_status_idx(challenge_id,status), INDEX cloud_band_tracks_user_id_created_at_idx(user_id,created_at)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE cloud_band_mixes (
 id CHAR(26) NOT NULL PRIMARY KEY, challenge_id CHAR(26) NOT NULL, created_by CHAR(26) NOT NULL, creator_type VARCHAR(10) NOT NULL,
 duration_seconds INTEGER NOT NULL, inputs JSON NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'QUEUED', object_key VARCHAR(255), size INTEGER, error_code VARCHAR(64),
 retain_until DATETIME(3) NOT NULL, version INTEGER NOT NULL DEFAULT 1, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL,
 INDEX cloud_band_mixes_challenge_id_status_idx(challenge_id,status), INDEX cloud_band_mixes_status_created_at_idx(status,created_at)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
