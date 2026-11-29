-- Prepare the regional directory without exposing an unverified school list or granting access.
INSERT IGNORE INTO regions (code,parent_code,name,enabled,version,created_at,updated_at)
VALUES ('CN-TJ','CN','天津',false,1,CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3));
