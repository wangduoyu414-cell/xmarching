-- Upgrade only the built-in publishing role. Preserve any unrelated grants.
UPDATE `roles`
SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'website:publish'),
    `updated_at` = CURRENT_TIMESTAMP(3)
WHERE `code` = 'DAILY_PUBLISHER'
  AND `built_in` = 1
  AND JSON_TYPE(`permissions`) = 'ARRAY'
  AND JSON_CONTAINS(`permissions`, JSON_QUOTE('website:publish')) = 0;
