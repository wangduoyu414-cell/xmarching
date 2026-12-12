-- Do not infer an audience from a legacy session. NULL scopes fail closed.
ALTER TABLE `companion_handoffs`
    ADD COLUMN `shared_turn_ids` JSON NULL,
    ADD COLUMN `recipient_ids` JSON NULL;
