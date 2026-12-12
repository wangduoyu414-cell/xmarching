-- Never enable the new inbox channel for sites with event updates disabled.
UPDATE `site_settings` SET `value` = JSON_SET(
  `value`, '$.channels.EVENT_SCHEDULE_CHANGED', JSON_ARRAY('INBOX')
)
WHERE `key` = 'notification.config'
  AND JSON_EXTRACT(`value`, '$.channels.EVENT_SCHEDULE_CHANGED') IS NULL
  AND JSON_CONTAINS(`value`, '"INBOX"', '$.channels.EVENT_UPDATE') = 1;
