-- Never infer SMS verification from a historical guardian declaration.
ALTER TABLE `users`
  ADD COLUMN `username` VARCHAR(50) NULL,
  ADD COLUMN `guardian_phone_verified_at` DATETIME(3) NULL,
  ADD UNIQUE INDEX `users_username_key`(`username`);

ALTER TABLE `verification_logs`
  MODIFY COLUMN `scene` ENUM('LOGIN', 'REGISTER', 'RESET_PASSWORD', 'VERIFY_OLD',
    'VERIFY_NEW', 'VERIFY_CONTACT', 'DELETE_ACCOUNT', 'BIND', 'GUARDIAN_REGISTER', 'GUARDIAN_RESET') NOT NULL;
