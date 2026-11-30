-- Change only the untouched institution default. Preserve all operator-edited navigation.
UPDATE tab_configs
SET tabs=JSON_SET(tabs, '$[0].path', '/learn/org'), version=version+1, updated_at=NOW(3)
WHERE persona='ORG_MEMBER' AND version=1
  AND JSON_UNQUOTE(JSON_EXTRACT(tabs, '$[0].key'))='requests'
  AND JSON_UNQUOTE(JSON_EXTRACT(tabs, '$[0].label'))='需求'
  AND JSON_UNQUOTE(JSON_EXTRACT(tabs, '$[0].path'))='/learn/requests';
-- PERFORMER's original opportunities default already points to /learn/opportunities.
