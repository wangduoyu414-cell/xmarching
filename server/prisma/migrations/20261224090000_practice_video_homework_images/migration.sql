ALTER TABLE files
  MODIFY purpose ENUM('CLOUD_BAND_MEDIA','MARKET_ASSET','ASSESSMENT_AUDIO','IM_MEDIA','MATCHING_ATTACHMENT','OPPORTUNITY_ATTACHMENT','ORG_PRODUCT_IMAGE','ORG_INVOICE','GEAR_MODEL_3D','COMMUNITY_IMAGE','HOMEWORK_MEDIA','HOMEWORK_FEEDBACK','YEARBOOK_COVER','VERIFICATION_EVIDENCE','AVATAR','REGISTRATION_ATTACHMENT','CONTENT_IMAGE','BANNER_IMAGE','QR_CODE','DOCUMENT','RESULT_IMPORT','REGISTRATION_DOCUMENT','SHARE_POSTER','PRACTICE_VIDEO','HOMEWORK_IMAGE') NOT NULL,
  ADD COLUMN check_in_id CHAR(26) NULL,
  ADD INDEX files_check_in_id_idx (check_in_id),
  ADD INDEX files_homework_id_idx (homework_id),
  ADD CONSTRAINT files_check_in_id_fkey FOREIGN KEY (check_in_id) REFERENCES check_ins(id)
    ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE site_settings
SET value = JSON_INSERT(value,
  '$.PRACTICE_VIDEO', JSON_OBJECT('mime', JSON_ARRAY('video/mp4','video/quicktime','video/webm'), 'maxBytes', 1073741824, 'bucket', 'PRIVATE'),
  '$.HOMEWORK_IMAGE', JSON_OBJECT('mime', JSON_ARRAY('image/jpeg','image/png','image/webp'), 'maxBytes', 10485760, 'bucket', 'PRIVATE')
), version = version + 1
WHERE `key` = 'upload.limits';

UPDATE site_settings
SET value = JSON_SET(value, '$.HOMEWORK_MEDIA.maxBytes', 1073741824), version = version + 1
WHERE `key` = 'upload.limits' AND JSON_EXTRACT(value, '$.HOMEWORK_MEDIA.maxBytes') = 209715200;
