-- New notification keys: post-event documents, followed events and activity sign-ups.
-- Only add missing keys so operator changes to existing channels are preserved.
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.REGISTRATION_DOCUMENT_READY', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.REGISTRATION_DOCUMENT_READY') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.EVENT_REGISTRATION_OPEN', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.EVENT_REGISTRATION_OPEN') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.EVENT_REGISTRATION_CLOSING', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.EVENT_REGISTRATION_CLOSING') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.EVENT_UPDATE', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.EVENT_UPDATE') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.ENROLLMENT_SUBMITTED', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.ENROLLMENT_SUBMITTED') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.ENROLLMENT_APPROVED', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.ENROLLMENT_APPROVED') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.ENROLLMENT_REJECTED', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.ENROLLMENT_REJECTED') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.ENROLLMENT_CONFIRMED', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.ENROLLMENT_CONFIRMED') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.ENROLLMENT_CANCELLED', JSON_ARRAY('EMAIL', 'INBOX'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.ENROLLMENT_CANCELLED') IS NULL;
UPDATE `site_settings` SET `value` = JSON_SET(`value`, '$.channels.ADMIN_NEW_ENROLLMENT', JSON_ARRAY('EMAIL'))
WHERE `key` = 'notification.config' AND JSON_EXTRACT(`value`, '$.channels.ADMIN_NEW_ENROLLMENT') IS NULL;

-- Course administration permissions for the built-in roles (custom roles are left to operators).
UPDATE `roles` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'course:read')
WHERE `code` IN ('SUPER_ADMIN', 'CONTENT_EDITOR', 'VIEWER') AND NOT JSON_CONTAINS(`permissions`, '"course:read"');
UPDATE `roles` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'course:write')
WHERE `code` IN ('SUPER_ADMIN', 'CONTENT_EDITOR') AND NOT JSON_CONTAINS(`permissions`, '"course:write"');
