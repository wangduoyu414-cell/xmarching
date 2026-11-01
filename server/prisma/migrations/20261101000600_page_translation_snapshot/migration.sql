ALTER TABLE page_versions ADD COLUMN translation_meta JSON NULL;
-- Only backfill metadata when the current draft still matches the published text.
UPDATE page_versions v JOIN pages p ON v.page_key=p.`key` AND v.version_no=p.current_version
SET v.translation_meta=p.translation_meta
WHERE v.title=p.title AND v.content=p.content;
