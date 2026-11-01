-- 01 §3.6 requires translation provenance for every translatable content dictionary.
ALTER TABLE `article_categories` ADD COLUMN `translation_meta` JSON NULL;
ALTER TABLE `expert_specialties` ADD COLUMN `translation_meta` JSON NULL;
ALTER TABLE `currencies` ADD COLUMN `translation_meta` JSON NULL;
ALTER TABLE `countries` ADD COLUMN `translation_meta` JSON NULL;
