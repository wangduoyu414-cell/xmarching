-- Editorial pages start unpublished. Operators review and publish through the existing page editor.
INSERT INTO `pages` (`key`, `title`, `content`, `requires_consent`, `current_version`, `version`, `created_at`, `updated_at`)
SELECT 'COMMUNITY_RULES', JSON_OBJECT('zh-CN', '社区公约', 'en', 'Community rules'), JSON_OBJECT(), false, 0, 0, NOW(3), NOW(3)
WHERE NOT EXISTS (SELECT 1 FROM `pages` WHERE `key` = 'COMMUNITY_RULES');
INSERT INTO `pages` (`key`, `title`, `content`, `requires_consent`, `current_version`, `version`, `created_at`, `updated_at`)
SELECT 'COMMUNITY_GOVERNANCE', JSON_OBJECT('zh-CN', '社区季度治理报告', 'en', 'Quarterly community governance reports'), JSON_OBJECT(), false, 0, 0, NOW(3), NOW(3)
WHERE NOT EXISTS (SELECT 1 FROM `pages` WHERE `key` = 'COMMUNITY_GOVERNANCE');
