CREATE TABLE team_rehearsals (
 id CHAR(26) NOT NULL, team_id CHAR(26) NOT NULL, show_id CHAR(26) NULL,
 title VARCHAR(120) NOT NULL, venue VARCHAR(120) NOT NULL, edition VARCHAR(64) NOT NULL,
 starts_at DATETIME(3) NOT NULL, version INT NOT NULL DEFAULT 1, cancelled BOOLEAN NOT NULL DEFAULT false,
 created_by CHAR(26) NOT NULL, updated_at DATETIME(3) NOT NULL,
 PRIMARY KEY(id), INDEX team_rehearsals_team_id_starts_at_idx(team_id, starts_at)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE rehearsal_seats (
 rehearsal_id CHAR(26) NOT NULL, member_id CHAR(26) NOT NULL, user_id CHAR(26) NOT NULL,
 position VARCHAR(160) NOT NULL, previous VARCHAR(160) NULL, intent VARCHAR(12) NULL,
 confirmation VARCHAR(12) NULL, attendance VARCHAR(12) NULL, version INT NOT NULL DEFAULT 1,
 PRIMARY KEY(rehearsal_id,member_id), INDEX rehearsal_seats_user_id_rehearsal_id_idx(user_id,rehearsal_id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
