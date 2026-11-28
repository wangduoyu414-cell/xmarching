-- MySQL fills a new NOT NULL JSON column on existing rows with JSON null.
-- Keep operator-managed arrays; only normalize the legacy empty value.
UPDATE courses SET skill_node_ids = JSON_ARRAY()
WHERE JSON_TYPE(skill_node_ids) = 'NULL';
