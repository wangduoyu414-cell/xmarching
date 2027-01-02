CREATE INDEX `live_messages_session_id_user_id_status_created_at_idx`
    ON `live_messages`(`session_id`, `user_id`, `status`, `created_at`);
