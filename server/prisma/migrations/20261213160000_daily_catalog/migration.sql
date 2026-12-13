-- Add the display copy grant only to existing built-in daily editors.
UPDATE `roles`
SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'catalog:content'),
    `updated_at` = CURRENT_TIMESTAMP(3)
WHERE `code` = 'DAILY_EDITOR'
  AND `built_in` = 1
  AND JSON_TYPE(`permissions`) = 'ARRAY'
  AND JSON_CONTAINS(`permissions`, JSON_QUOTE('catalog:content')) = 0;
