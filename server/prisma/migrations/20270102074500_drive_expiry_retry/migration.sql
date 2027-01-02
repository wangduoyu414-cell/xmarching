ALTER TABLE `drive_orders`
    ADD COLUMN `expiry_retry_at` DATETIME(3) NULL,
    ADD COLUMN `expiry_failures` INTEGER NOT NULL DEFAULT 0,
    ADD INDEX `drive_orders_status_expiry_retry_at_payment_deadline_at_idx` (`status`, `expiry_retry_at`, `payment_deadline_at`);
