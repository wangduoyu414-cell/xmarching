-- Preserve existing names; specifications remain compatible with existing JSON strings.
ALTER TABLE gear_categories ADD COLUMN name_i18n JSON NULL;
UPDATE gear_categories SET name_i18n=JSON_OBJECT('zh-CN',name);
ALTER TABLE gear_categories DROP COLUMN name, CHANGE COLUMN name_i18n name JSON NOT NULL;
