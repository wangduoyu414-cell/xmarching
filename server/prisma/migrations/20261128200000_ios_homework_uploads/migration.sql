-- Add mobile recorder types without changing configured sizes, buckets or other purposes.
UPDATE site_settings SET value=JSON_ARRAY_APPEND(value,'$.HOMEWORK_MEDIA.mime','video/quicktime'),version=version+1
WHERE `key`='upload.limits' AND JSON_TYPE(JSON_EXTRACT(value,'$.HOMEWORK_MEDIA.mime'))='ARRAY'
AND JSON_CONTAINS(JSON_EXTRACT(value,'$.HOMEWORK_MEDIA.mime'),JSON_QUOTE('video/quicktime'))=0;
UPDATE site_settings SET value=JSON_ARRAY_APPEND(value,'$.HOMEWORK_MEDIA.mime','audio/x-m4a'),version=version+1
WHERE `key`='upload.limits' AND JSON_TYPE(JSON_EXTRACT(value,'$.HOMEWORK_MEDIA.mime'))='ARRAY'
AND JSON_CONTAINS(JSON_EXTRACT(value,'$.HOMEWORK_MEDIA.mime'),JSON_QUOTE('audio/x-m4a'))=0;
UPDATE site_settings SET value=JSON_ARRAY_APPEND(value,'$.HOMEWORK_MEDIA.mime','audio/aac'),version=version+1
WHERE `key`='upload.limits' AND JSON_TYPE(JSON_EXTRACT(value,'$.HOMEWORK_MEDIA.mime'))='ARRAY'
AND JSON_CONTAINS(JSON_EXTRACT(value,'$.HOMEWORK_MEDIA.mime'),JSON_QUOTE('audio/aac'))=0;
UPDATE site_settings SET value=JSON_ARRAY_APPEND(value,'$.HOMEWORK_FEEDBACK.mime','audio/x-m4a'),version=version+1
WHERE `key`='upload.limits' AND JSON_TYPE(JSON_EXTRACT(value,'$.HOMEWORK_FEEDBACK.mime'))='ARRAY'
AND JSON_CONTAINS(JSON_EXTRACT(value,'$.HOMEWORK_FEEDBACK.mime'),JSON_QUOTE('audio/x-m4a'))=0;
UPDATE site_settings SET value=JSON_ARRAY_APPEND(value,'$.HOMEWORK_FEEDBACK.mime','audio/aac'),version=version+1
WHERE `key`='upload.limits' AND JSON_TYPE(JSON_EXTRACT(value,'$.HOMEWORK_FEEDBACK.mime'))='ARRAY'
AND JSON_CONTAINS(JSON_EXTRACT(value,'$.HOMEWORK_FEEDBACK.mime'),JSON_QUOTE('audio/aac'))=0;
