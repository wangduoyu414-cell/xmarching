ALTER TABLE homework_submissions
 ADD COLUMN attempt INTEGER NOT NULL DEFAULT 1,
 ADD COLUMN previous_submission_id CHAR(26) NULL,
 ADD COLUMN return_reason TEXT NULL,
 DROP INDEX homework_submissions_homework_id_user_id_key,
 ADD UNIQUE INDEX homework_submissions_homework_id_user_id_attempt_key(homework_id,user_id,attempt);
