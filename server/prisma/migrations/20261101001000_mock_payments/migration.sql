ALTER TABLE registrations MODIFY payment_method ENUM('OFFLINE_WECHAT','OFFLINE_ALIPAY','BANK_TRANSFER','CASH','PAYPAL_MANUAL','OTHER','WECHAT_PAY','ALIPAY','PAYPAL') NULL;
CREATE TABLE payments (
 id CHAR(26) NOT NULL PRIMARY KEY,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL,
 business_type ENUM('ORDER','REGISTRATION') NOT NULL, business_id CHAR(26) NOT NULL, user_id CHAR(26) NOT NULL,
 provider VARCHAR(20) NOT NULL, method VARCHAR(20) NOT NULL, amount INTEGER NOT NULL, amount_base INTEGER NOT NULL, currency CHAR(3) NOT NULL,
 status ENUM('CREATED','PAID','FAILED','CLOSED','REFUNDING','REFUNDED') NOT NULL,
 active_key VARCHAR(50) NULL, transaction_id VARCHAR(100) NULL, refund_transaction_id VARCHAR(100) NULL, callback JSON NULL,
 paid_at DATETIME(3) NULL, expires_at DATETIME(3) NOT NULL, return_url VARCHAR(1000) NOT NULL,
 refund_amount INTEGER NULL, refund_remark VARCHAR(200) NULL, restock BOOLEAN NOT NULL DEFAULT false,
 UNIQUE INDEX payments_active_key_key(active_key), UNIQUE INDEX payments_provider_transaction_id_key(provider,transaction_id),
 UNIQUE INDEX payments_provider_refund_transaction_id_key(provider,refund_transaction_id),
 INDEX payments_business_type_business_id_created_at_idx(business_type,business_id,created_at), INDEX payments_status_expires_at_idx(status,expires_at)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE mock_payment_ledger (
 payment_id CHAR(26) NOT NULL PRIMARY KEY, updated_at DATETIME(3) NOT NULL, provider VARCHAR(20) NOT NULL,
 transaction_id VARCHAR(100) NOT NULL, status ENUM('CREATED','PAID','FAILED','CLOSED','REFUNDING','REFUNDED') NOT NULL,
 amount INTEGER NOT NULL, currency CHAR(3) NOT NULL, refund_amount INTEGER NULL, refund_transaction_id VARCHAR(100) NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
