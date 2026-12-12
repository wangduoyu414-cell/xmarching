ALTER TABLE `challenges`
  ADD COLUMN `bpm` INTEGER NULL;

ALTER TABLE `cloud_band_tracks`
  ADD COLUMN `suggested_offset_ms` INTEGER NULL;
