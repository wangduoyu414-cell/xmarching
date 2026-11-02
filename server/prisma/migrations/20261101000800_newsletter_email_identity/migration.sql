-- Subscription email identities use the same exact comparison as verified account emails.
UPDATE `newsletter_subscribers` SET `email` = LOWER(TRIM(`email`));
ALTER TABLE `newsletter_subscribers`
  MODIFY `email` VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
