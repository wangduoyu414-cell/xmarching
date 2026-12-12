ALTER TABLE team_rehearsals MODIFY created_by CHAR(26) NULL;
ALTER TABLE rehearsal_seats ADD UNIQUE INDEX rehearsal_seats_rehearsal_id_user_id_key(rehearsal_id, user_id);
