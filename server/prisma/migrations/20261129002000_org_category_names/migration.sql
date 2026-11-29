-- Preserve every existing category name as Simplified Chinese before changing storage type.
ALTER TABLE org_categories ADD COLUMN name_i18n JSON NULL;
UPDATE org_categories SET name_i18n=JSON_OBJECT('zh-CN',name);
ALTER TABLE org_categories DROP COLUMN name, CHANGE COLUMN name_i18n name JSON NOT NULL;
