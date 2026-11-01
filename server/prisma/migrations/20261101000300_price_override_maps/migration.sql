-- P0 incorrectly mapped Price.priceOverrides to INT. A scalar zero was the empty
-- placeholder; it becomes an empty currency map. Abort rather than discard any
-- nonzero legacy scalar whose currency cannot be inferred.
ALTER TABLE `events` ADD CONSTRAINT `events_p1_price_map_guard` CHECK (`price_overrides` = 0);
ALTER TABLE `product_skus` ADD CONSTRAINT `skus_p1_price_map_guard` CHECK (`price_overrides` = 0);

ALTER TABLE `events` ADD COLUMN `price_overrides_map` JSON NULL;
UPDATE `events` SET `price_overrides_map` = JSON_OBJECT();
ALTER TABLE `events`
  DROP CHECK `events_p1_price_map_guard`,
  DROP COLUMN `price_overrides`,
  CHANGE COLUMN `price_overrides_map` `price_overrides` JSON NOT NULL;

ALTER TABLE `product_skus` ADD COLUMN `price_overrides_map` JSON NULL;
UPDATE `product_skus` SET `price_overrides_map` = JSON_OBJECT();
ALTER TABLE `product_skus`
  DROP CHECK `skus_p1_price_map_guard`,
  DROP COLUMN `price_overrides`,
  CHANGE COLUMN `price_overrides_map` `price_overrides` JSON NOT NULL;
