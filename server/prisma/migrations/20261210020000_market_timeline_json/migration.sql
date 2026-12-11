-- Allow native 3D timelines without changing configured sizes, buckets or other upload purposes.
UPDATE site_settings
SET value = JSON_ARRAY_APPEND(value, '$.MARKET_ASSET.mime', 'application/json'),
    version = version + 1
WHERE `key` = 'upload.limits'
  AND JSON_TYPE(JSON_EXTRACT(value, '$.MARKET_ASSET.mime')) = 'ARRAY'
  AND JSON_CONTAINS(JSON_EXTRACT(value, '$.MARKET_ASSET.mime'), JSON_QUOTE('application/json')) = 0;
