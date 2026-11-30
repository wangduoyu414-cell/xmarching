CREATE TABLE `im_read_states` (
  `user_id` CHAR(26) NOT NULL,
  `target_type` VARCHAR(20) NOT NULL,
  `target_id` CHAR(26) NOT NULL,
  `read_at` DATETIME(3) NOT NULL,
  `message_id` CHAR(26) NOT NULL,
  PRIMARY KEY (`user_id`, `target_type`, `target_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
