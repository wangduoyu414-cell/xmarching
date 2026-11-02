-- The existing unique index will reject conflicting legacy NULL-group rows rather than discard results.
UPDATE event_results SET division_code = '' WHERE division_code IS NULL;
ALTER TABLE event_results MODIFY division_code VARCHAR(30) NOT NULL DEFAULT '';
