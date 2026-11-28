INSERT INTO site_settings (`key`, `value`, version, created_at, updated_at)
VALUES ('homeHero', JSON_OBJECT(
  'imageFileId', NULL, 'width', 1, 'height', 1, 'performers', JSON_ARRAY(), 'caption', JSON_OBJECT(),
  'lenses', JSON_OBJECT(
    'all', JSON_OBJECT('x', 0.5, 'y', 0.5, 'scale', 1, 'markX', 0.5, 'markY', 0.5),
    'drums', JSON_OBJECT('x', 0.5, 'y', 0.5, 'scale', 1, 'markX', 0.5, 'markY', 0.5),
    'brass', JSON_OBJECT('x', 0.5, 'y', 0.5, 'scale', 1, 'markX', 0.5, 'markY', 0.5),
    'guard', JSON_OBJECT('x', 0.5, 'y', 0.5, 'scale', 1, 'markX', 0.5, 'markY', 0.5)
  )
), 0, NOW(3), NOW(3)) ON DUPLICATE KEY UPDATE `key` = VALUES(`key`);
