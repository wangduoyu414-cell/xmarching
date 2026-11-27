ALTER TABLE payments
  ADD COLUMN channel_mode VARCHAR(12) NOT NULL DEFAULT 'MOCK',
  ADD COLUMN merchant_key VARCHAR(180) NULL,
  ADD COLUMN exception VARCHAR(80) NULL,
  ADD COLUMN refunded_at DATETIME(3) NULL,
  ADD COLUMN refund_request_no CHAR(26) NULL,
  ADD COLUMN retry_after DATETIME(3) NULL,
  ADD COLUMN operation_key CHAR(26) NULL,
  ADD COLUMN operation_until DATETIME(3) NULL,
  ADD COLUMN gateway_closed_at DATETIME(3) NULL,
  ADD COLUMN checkout JSON NULL;
ALTER TABLE user_identities ADD COLUMN verified_app_id VARCHAR(128) NULL;
ALTER TABLE user_sessions ADD COLUMN wx_identity_id CHAR(26) NULL;
