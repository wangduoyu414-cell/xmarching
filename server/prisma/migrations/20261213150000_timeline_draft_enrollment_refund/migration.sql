-- Existing publications stay in their original columns. Unreviewed drafts
-- (including any legacy drafts still linked from lessons) stay private.
ALTER TABLE `lesson_timelines` ADD COLUMN `draft` JSON NULL;

ALTER TABLE `enrollments`
  ADD COLUMN `refund_status` ENUM('REFUND_PENDING', 'REFUNDED') NULL,
  ADD COLUMN `refund_reference` VARCHAR(100) NULL,
  ADD COLUMN `refunded_by` CHAR(26) NULL,
  ADD COLUMN `refunded_at` DATETIME(3) NULL,
  ADD UNIQUE INDEX `enrollments_refund_reference_key` (`refund_reference`),
  ADD INDEX `enrollments_refund_status_created_at_idx` (`refund_status`, `created_at`);

-- Reconcile old cancellations manually. A payment alone never proves a refund.
UPDATE `enrollments`
SET `refund_status` = 'REFUND_PENDING'
WHERE `status` = 'CANCELLED' AND `paid_at` IS NOT NULL
  AND JSON_EXTRACT(`quote`, '$.finalBase') > 0;
