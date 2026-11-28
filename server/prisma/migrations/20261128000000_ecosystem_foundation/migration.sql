-- AlterTable
ALTER TABLE `teams` ADD COLUMN `region_code` VARCHAR(32) NULL,
    ADD COLUMN `school_id` CHAR(26) NULL;

-- CreateTable
CREATE TABLE `feature_flags` (
    `key` VARCHAR(40) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_by` CHAR(26) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_personas` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `persona` VARCHAR(30) NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SELF_DECLARED',
    `verification_id` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `user_personas_user_id_status_is_primary_idx`(`user_id`, `status`, `is_primary`),
    UNIQUE INDEX `user_personas_user_id_persona_key`(`user_id`, `persona`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scope_roles` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NULL,
    `role` VARCHAR(30) NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL,
    `scope_id` VARCHAR(64) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `label` VARCHAR(200) NULL,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `assigned_by` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `scope_roles_user_id_status_idx`(`user_id`, `status`),
    INDEX `scope_roles_scope_type_scope_id_status_idx`(`scope_type`, `scope_id`, `status`),
    INDEX `scope_roles_status_ends_at_idx`(`status`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `regions` (
    `code` VARCHAR(32) NOT NULL,
    `parent_code` VARCHAR(32) NULL,
    `name` VARCHAR(100) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `regions_parent_code_enabled_idx`(`parent_code`, `enabled`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tab_configs` (
    `id` CHAR(26) NOT NULL,
    `persona` VARCHAR(30) NOT NULL,
    `tabs` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `tab_configs_persona_key`(`persona`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `season_phases` (
    `id` CHAR(26) NOT NULL,
    `year` INTEGER NOT NULL,
    `phase` VARCHAR(20) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `modules` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `season_phases_year_phase_key`(`year`, `phase`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `policy_keys` (
    `key` VARCHAR(64) NOT NULL,
    `label` VARCHAR(100) NOT NULL,
    `feature` VARCHAR(40) NOT NULL,
    `value_type` VARCHAR(20) NOT NULL,
    `options` JSON NOT NULL,
    `allowed_scopes` JSON NOT NULL,
    `strictest` VARCHAR(30) NOT NULL,
    `minor_default` JSON NOT NULL,
    `adult_default` JSON NOT NULL,
    `platform_locked` BOOLEAN NOT NULL DEFAULT false,
    `description` TEXT NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `policy_settings` (
    `id` CHAR(26) NOT NULL,
    `key` VARCHAR(64) NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL,
    `scope_id` VARCHAR(64) NOT NULL,
    `value` JSON NOT NULL,
    `locked` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_by` CHAR(26) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `policy_settings_scope_type_scope_id_idx`(`scope_type`, `scope_id`),
    UNIQUE INDEX `policy_settings_key_scope_type_scope_id_key`(`key`, `scope_type`, `scope_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `policy_audits` (
    `id` CHAR(26) NOT NULL,
    `key` VARCHAR(64) NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL,
    `scope_id` VARCHAR(64) NOT NULL,
    `before` JSON NULL,
    `after` JSON NOT NULL,
    `actor_id` CHAR(26) NOT NULL,
    `actor_type` VARCHAR(10) NOT NULL,
    `reason` VARCHAR(200) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `policy_audits_key_scope_type_scope_id_at_idx`(`key`, `scope_type`, `scope_id`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ops_tasks` (
    `id` CHAR(26) NOT NULL,
    `source` VARCHAR(30) NOT NULL,
    `ref_type` VARCHAR(40) NOT NULL,
    `ref_id` VARCHAR(64) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 1,
    `sla_due_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `assignee_admin_id` CHAR(26) NULL,
    `owner_scope_type` VARCHAR(20) NOT NULL DEFAULT 'PLATFORM',
    `owner_scope_id` VARCHAR(64) NOT NULL DEFAULT 'PLATFORM',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `ops_tasks_status_priority_sla_due_at_idx`(`status`, `priority`, `sla_due_at`),
    INDEX `ops_tasks_owner_scope_type_owner_scope_id_status_idx`(`owner_scope_type`, `owner_scope_id`, `status`),
    UNIQUE INDEX `ops_tasks_source_ref_type_ref_id_key`(`source`, `ref_type`, `ref_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `automation_rules` (
    `id` CHAR(26) NOT NULL,
    `key` VARCHAR(64) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `params` JSON NOT NULL,
    `updated_by` CHAR(26) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `automation_rules_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ops_digest_settings` (
    `key` VARCHAR(20) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `time` VARCHAR(5) NOT NULL DEFAULT '08:00',
    `timezone` VARCHAR(64) NOT NULL DEFAULT 'Asia/Shanghai',
    `channels` JSON NOT NULL,
    `recipient_admin_ids` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `activity_events` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NULL,
    `anonymous_id` VARCHAR(64) NULL,
    `type` VARCHAR(40) NOT NULL,
    `target_type` VARCHAR(40) NULL,
    `target_id` VARCHAR(64) NULL,
    `team_id` CHAR(26) NULL,
    `context` JSON NOT NULL,
    `dedupe_key` VARCHAR(191) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `activity_events_dedupe_key_key`(`dedupe_key`),
    INDEX `activity_events_team_id_at_type_idx`(`team_id`, `at`, `type`),
    INDEX `activity_events_user_id_at_idx`(`user_id`, `at`),
    INDEX `activity_events_type_at_idx`(`type`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `metric_snapshots` (
    `id` CHAR(26) NOT NULL,
    `metric` VARCHAR(64) NOT NULL,
    `scope` VARCHAR(64) NOT NULL,
    `date` DATE NOT NULL,
    `season_year` INTEGER NOT NULL,
    `value` DECIMAL(20, 4) NOT NULL,
    `computed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `metric_snapshots_metric_scope_date_season_year_key`(`metric`, `scope`, `date`, `season_year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `schools` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `aliases` JSON NOT NULL,
    `region_code` VARCHAR(32) NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `source` VARCHAR(30) NOT NULL,
    `merged_into_id` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `schools_region_code_status_name_idx`(`region_code`, `status`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `school_affiliations` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `school_id` CHAR(26) NOT NULL,
    `enroll_year` INTEGER NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `via` VARCHAR(20) NOT NULL,
    `reviewed_by` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `school_affiliations_school_id_status_idx`(`school_id`, `status`),
    UNIQUE INDEX `school_affiliations_user_id_school_id_key`(`user_id`, `school_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `guardian_bindings` (
    `id` CHAR(26) NOT NULL,
    `child_user_id` CHAR(26) NOT NULL,
    `guardian_user_id` CHAR(26) NOT NULL,
    `relationship` VARCHAR(50) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `bound_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `guardian_bindings_guardian_user_id_status_idx`(`guardian_user_id`, `status`),
    UNIQUE INDEX `guardian_bindings_child_user_id_guardian_user_id_key`(`child_user_id`, `guardian_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `team_members` (
    `id` CHAR(26) NOT NULL,
    `team_id` CHAR(26) NOT NULL,
    `person_id` CHAR(26) NULL,
    `user_id` CHAR(26) NULL,
    `role` VARCHAR(30) NOT NULL,
    `section_code` VARCHAR(64) NULL,
    `from_year` INTEGER NULL,
    `to_year` INTEGER NULL,
    `status` VARCHAR(20) NOT NULL,
    `join_method` VARCHAR(30) NOT NULL,
    `confirmed_by` CHAR(26) NULL,
    `graduated_at` DATETIME(3) NULL,
    `last_show_id` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `team_members_team_id_status_idx`(`team_id`, `status`),
    INDEX `team_members_user_id_status_idx`(`user_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('identity',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('policies',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('schools',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('graph',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('claims',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('learning',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('community',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('organizations',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('gear',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('matching',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('live',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('im',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('companion',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('season',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('market',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('knowledge',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('operations',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('analytics',false,1,NOW(3));

INSERT INTO feature_flags (`key`,enabled,version,updated_at) VALUES ('yearbook',false,1,NOW(3));
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('chat.dm.student','学生之间私聊','im','ENUM','["OFF","SECTION","TEAM","SCHOOL","ALL"]','["PLATFORM","REGION","SCHOOL","TEAM","PARENT"]','RANK','{"kind":"ENUM","choice":"TEAM"}','{"kind":"ENUM","choice":"ALL"}',false,'学生之间私聊');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('chat.dm.teacherStudent','师生私聊','im','ENUM','["OFF","TEAM_TEACHERS","VERIFIED_TEACHERS"]','["PLATFORM","SCHOOL","TEAM","PARENT"]','RANK','{"kind":"ENUM","choice":"TEAM_TEACHERS"}','{"kind":"ENUM","choice":"VERIFIED_TEACHERS"}',false,'师生私聊');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('social.friendRequest','陌生人加好友','im','ENUM','["OFF","VERIFY","ON"]','["PLATFORM","PARENT","USER"]','RANK','{"kind":"ENUM","choice":"OFF"}','{"kind":"ENUM","choice":"VERIFY"}',false,'陌生人加好友');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('chat.group.create','学员建群','im','ENUM','["OFF","TEACHER_APPROVAL","ON"]','["SCHOOL","TEAM"]','RANK','{"kind":"ENUM","choice":"TEACHER_APPROVAL"}','{"kind":"ENUM","choice":"ON"}',false,'学员建群');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('chat.media','消息媒体','im','OBJECT','[]','["PLATFORM","TEAM","CHANNEL"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"image","value":"true"},{"key":"audio","value":"true"},{"key":"video","value":"false"},{"key":"file","value":"false"},{"key":"link","value":"false"}]}','{"kind":"OBJECT","fields":[{"key":"image","value":"true"},{"key":"audio","value":"true"},{"key":"video","value":"true"},{"key":"file","value":"true"},{"key":"link","value":"true"}]}',false,'消息媒体');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('notify.quietHours','夜间免打扰','identity','TIME_RANGE','[]','["PLATFORM","SCHOOL","PARENT"]','QUIET_UNION','{"kind":"TIME_RANGE","start":"22:00","end":"07:00","timezone":"Asia/Shanghai"}','{"kind":"TIME_RANGE","start":"00:00","end":"00:00","timezone":"Asia/Shanghai"}',false,'夜间免打扰');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('channel.confidential','保密频道','im','OBJECT','[]','["CHANNEL"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"download","value":"false"},{"key":"forward","value":"false"},{"key":"screenshotNotice","value":"true"},{"key":"watermark","value":"true"}]}','{"kind":"OBJECT","fields":[{"key":"download","value":"false"},{"key":"forward","value":"false"},{"key":"screenshotNotice","value":"true"},{"key":"watermark","value":"true"}]}',false,'保密频道');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('ranking.individual','个人排行榜','learning','ENUM','["OFF","TEAM","ALL"]','["PLATFORM","TEAM"]','RANK','{"kind":"ENUM","choice":"TEAM"}','{"kind":"ENUM","choice":"ALL"}',false,'个人排行榜');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('ui.reactions','反应数与评论','community','OBJECT','[]','["PLATFORM","CHANNEL"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"counts","value":"true"},{"key":"comments","value":"true"}]}','{"kind":"OBJECT","fields":[{"key":"counts","value":"true"},{"key":"comments","value":"true"}]}',false,'反应数与评论');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('work.visibility','作品公开范围','graph','ENUM','["PRIVATE","TEAM","PUBLIC"]','["TEAM","PARENT","USER"]','RANK','{"kind":"ENUM","choice":"TEAM"}','{"kind":"ENUM","choice":"PUBLIC"}',false,'作品公开范围');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('camera.followAlong','摄像头跟练','learning','OBJECT','[]','["PLATFORM","SCHOOL","PARENT","USER"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"firstUseConsent","value":"true"},{"key":"guardianUnder14","value":"true"}]}','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"firstUseConsent","value":"true"},{"key":"guardianUnder14","value":"false"}]}',false,'摄像头跟练');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('homework.video','录像作业','learning','OBJECT','[]','["PLATFORM","SCHOOL","TEAM"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"retentionDays","value":"180"},{"key":"viewers","value":"TEAM_TEACHERS"}]}','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"retentionDays","value":"180"},{"key":"viewers","value":"TEAM_TEACHERS"}]}',false,'录像作业');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('assessment.audio','录音评测','learning','OBJECT','[]','["PLATFORM","SCHOOL","PARENT"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"uploadRaw","value":"false"}]}','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"uploadRaw","value":"false"}]}',false,'录音评测');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('ai.companion','AI 伴学','companion','ENUM','["OFF","COURSE_ONLY","OPEN"]','["PLATFORM","SCHOOL","PARENT"]','RANK','{"kind":"ENUM","choice":"COURSE_ONLY"}','{"kind":"ENUM","choice":"OPEN"}',false,'AI 伴学');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('live.interaction','直播互动','live','OBJECT','[]','["PLATFORM","LIVE"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"bulletComments","value":"true"},{"key":"preReview","value":"true"},{"key":"micInviteOnly","value":"true"}]}','{"kind":"OBJECT","fields":[{"key":"bulletComments","value":"true"},{"key":"preReview","value":"true"},{"key":"micInviteOnly","value":"true"}]}',false,'直播互动');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('live.replayDownload','直播回放下载','live','BOOL','[]','["LIVE"]','AND','{"kind":"BOOL","boolean":false}','{"kind":"BOOL","boolean":false}',false,'直播回放下载');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('purchase.virtual','购买虚拟课程','learning','ENUM','["OFF","GUARDIAN","ON"]','["PLATFORM","PARENT"]','RANK','{"kind":"ENUM","choice":"GUARDIAN"}','{"kind":"ENUM","choice":"ON"}',false,'购买虚拟课程');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('pay.iosWechatHidePrice','iOS 微信隐藏价格及购买','learning','BOOL','[]','["PLATFORM"]','MAX','{"kind":"BOOL","boolean":true}','{"kind":"BOOL","boolean":true}',false,'iOS 微信隐藏价格及购买');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('profile.identityDisplay','身份信息展示','identity','OBJECT','[]','["PLATFORM","USER"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"school","value":"true"},{"key":"realName","value":"TEAM"}]}','{"kind":"OBJECT","fields":[{"key":"school","value":"true"},{"key":"realName","value":"TEAM"}]}',false,'身份信息展示');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('share.poster','分享海报','graph','OBJECT','[]','["PLATFORM","PARENT"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"schoolName","value":"false"}]}','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"schoolName","value":"false"}]}',false,'分享海报');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('market.access','创作者市场权限','market','OBJECT','[]','["PLATFORM"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"upload","value":"false"},{"key":"purchase","value":"GUARDIAN"}]}','{"kind":"OBJECT","fields":[{"key":"upload","value":"true"},{"key":"purchase","value":"ON"}]}',false,'创作者市场权限');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('guardian.visibility','家长可见范围','schools','OBJECT','[]','["PLATFORM","PARENT"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"learningReport","value":"true"},{"key":"dmContactList","value":"false"}]}','{"kind":"OBJECT","fields":[{"key":"learningReport","value":"false"},{"key":"dmContactList","value":"false"}]}',false,'家长可见范围');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('community.publicPost','公开发帖与回答','community','ENUM','["OFF","SECTION_REVIEW","ON"]','["PLATFORM","SCHOOL","PARENT"]','RANK','{"kind":"ENUM","choice":"SECTION_REVIEW"}','{"kind":"ENUM","choice":"ON"}',false,'公开发帖与回答');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('community.adultReplyToMinor','成年人回复未成年人','community','ENUM','["OFF","VERIFIED_TEACHERS","ON"]','["PLATFORM","SCHOOL","PARENT"]','RANK','{"kind":"ENUM","choice":"VERIFIED_TEACHERS"}','{"kind":"ENUM","choice":"VERIFIED_TEACHERS"}',false,'成年人回复未成年人');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('org.contactIndividuals','机构联系个人','organizations','ENUM','["OFF","PARTIES_ONLY"]','["PLATFORM"]','RANK','{"kind":"ENUM","choice":"OFF"}','{"kind":"ENUM","choice":"PARTIES_ONLY"}',true,'机构联系个人');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('matching.requestCreate','创建需求单','matching','ENUM','["OFF","VERIFIED_MANAGERS"]','["PLATFORM","SCHOOL"]','RANK','{"kind":"ENUM","choice":"OFF"}','{"kind":"ENUM","choice":"VERIFIED_MANAGERS"}',false,'创建需求单');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('opportunity.apply','机会投递','matching','ENUM','["OFF","AFFILIATED_GUARDIAN","ALL"]','["PLATFORM","PARENT"]','RANK','{"kind":"ENUM","choice":"AFFILIATED_GUARDIAN"}','{"kind":"ENUM","choice":"ALL"}',false,'机会投递');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('resume.visibility','履历可见范围','graph','ENUM','["PRIVATE","TEAM","PUBLIC"]','["PLATFORM","PARENT","USER"]','RANK','{"kind":"ENUM","choice":"TEAM"}','{"kind":"ENUM","choice":"PUBLIC"}',false,'履历可见范围');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('roster.display','名册展示','graph','ENUM','["DOT","NICKNAME"]','["TEAM","PARENT","USER"]','RANK','{"kind":"ENUM","choice":"DOT"}','{"kind":"ENUM","choice":"NICKNAME"}',false,'名册展示');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('purchase.maxPrepaidMonths','学堂预付周期上限','learning','NUMBER','[]','["PLATFORM"]','MIN','{"kind":"NUMBER","number":3}','{"kind":"NUMBER","number":3}',false,'不得通过套餐或分次连购绕过未消费预付周期上限；不提供年卡。');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('org.membershipCharging','机构入驻收费','organizations','BOOL','[]','["PLATFORM"]','AND','{"kind":"BOOL","boolean":true}','{"kind":"BOOL","boolean":true}',false,'机构入驻收费');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('matching.individualProviderFee','个人服务者回应收费','matching','BOOL','[]','["PLATFORM"]','AND','{"kind":"BOOL","boolean":false}','{"kind":"BOOL","boolean":false}',false,'个人服务者回应收费');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('matching.dealMode','成交方式','matching','ENUM','["MATCH_ONLY","PLATFORM_PAY"]','["PLATFORM","CATEGORY","ORG"]','RANK','{"kind":"ENUM","choice":"MATCH_ONLY"}','{"kind":"ENUM","choice":"MATCH_ONLY"}',false,'成交方式');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('matching.commissionRate','平台佣金百分比','matching','NUMBER','[]','["PLATFORM","CATEGORY","ORG"]','OVERRIDE','{"kind":"NUMBER","number":0}','{"kind":"NUMBER","number":0}',false,'平台佣金百分比');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('matching.autoConfirmDays','自动确认交付天数','matching','NUMBER','[]','["PLATFORM","CATEGORY"]','OVERRIDE','{"kind":"NUMBER","number":7}','{"kind":"NUMBER","number":7}',false,'自动确认交付天数');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('matching.requestTtlDays','需求有效天数','matching','NUMBER','[]','["PLATFORM","CATEGORY"]','OVERRIDE','{"kind":"NUMBER","number":14}','{"kind":"NUMBER","number":14}',false,'需求有效天数');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('community.orgWeeklyPostLimit','机构每周发帖上限','community','NUMBER','[]','["PLATFORM"]','MIN','{"kind":"NUMBER","number":2}','{"kind":"NUMBER","number":2}',false,'机构每周发帖上限');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('community.sponsorship','赞助内容','community','BOOL','[]','["PLATFORM"]','AND','{"kind":"BOOL","boolean":true}','{"kind":"BOOL","boolean":true}',false,'允许赞助内容时始终强制显示赞助标记，后台不能关闭标记。');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('community.sections','广场分区','community','OBJECT','[]','["PLATFORM"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"general","value":"true"},{"key":"brass","value":"true"},{"key":"woodwind","value":"true"},{"key":"percussion","value":"true"},{"key":"guard","value":"false"},{"key":"drill","value":"false"}]}','{"kind":"OBJECT","fields":[{"key":"general","value":"true"},{"key":"brass","value":"true"},{"key":"woodwind","value":"true"},{"key":"percussion","value":"true"},{"key":"guard","value":"false"},{"key":"drill","value":"false"}]}',false,'广场分区');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('results.cooldownHours','成绩冷静期小时','season','NUMBER','[]','["PLATFORM","EVENT"]','MAX','{"kind":"NUMBER","number":72}','{"kind":"NUMBER","number":72}',false,'成绩冷静期小时');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('results.cooldownPosters','冷静期成绩发言','season','ENUM','["OFF","VERIFIED_TRUST_1","ADULTS"]','["PLATFORM","EVENT"]','RANK','{"kind":"ENUM","choice":"OFF"}','{"kind":"ENUM","choice":"VERIFIED_TRUST_1"}',false,'冷静期成绩发言');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('results.minorPosting','未成年人成绩讨论','season','BOOL','[]','["PLATFORM","PARENT"]','AND','{"kind":"BOOL","boolean":false}','{"kind":"BOOL","boolean":false}',false,'未成年人成绩讨论');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('results.inquiry','成绩问询','season','OBJECT','[]','["PLATFORM","EVENT"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"submitDays","value":"7"},{"key":"answerDays","value":"15"}]}','{"kind":"OBJECT","fields":[{"key":"enabled","value":"true"},{"key":"submitDays","value":"7"},{"key":"answerDays","value":"15"}]}',false,'成绩问询');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('results.inquirySummaryPublic','匿名问询汇总公开','season','BOOL','[]','["PLATFORM"]','AND','{"kind":"BOOL","boolean":true}','{"kind":"BOOL","boolean":true}',false,'匿名问询汇总公开');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('opportunity.commercialForMinors','未成年人商演及驻场','matching','BOOL','[]','["PLATFORM"]','AND','{"kind":"BOOL","boolean":false}','{"kind":"BOOL","boolean":false}',true,'未成年人商演及驻场');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('opportunity.preReview','机会发布先审','matching','ENUM','["ALL","COMMERCIAL","OFF"]','["PLATFORM"]','RANK','{"kind":"ENUM","choice":"ALL"}','{"kind":"ENUM","choice":"COMMERCIAL"}',false,'机会发布先审');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('moderation.preReviewBelowTrust','信任等级先审阈值','community','NUMBER','[]','["PLATFORM","SPACE"]','MAX','{"kind":"NUMBER","number":4}','{"kind":"NUMBER","number":1}',false,'未成年人另外适用强制先审规则，不因达到等级 4 免审。');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('moderation.autoHideReports','自动隐藏举报人数','community','NUMBER','[]','["PLATFORM"]','MIN','{"kind":"NUMBER","number":3}','{"kind":"NUMBER","number":3}',false,'只计不同且信任等级 2 以上用户的有效举报。');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('claim.autoApprove','认领自动通过','claims','ENUM','["OFF","REGISTRATION"]','["PLATFORM"]','RANK','{"kind":"ENUM","choice":"OFF"}','{"kind":"ENUM","choice":"REGISTRATION"}',false,'认领自动通过');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('team.inviteAutoConfirm','邀请码成员自动确认','schools','BOOL','[]','["PLATFORM","SCHOOL","TEAM"]','AND','{"kind":"BOOL","boolean":true}','{"kind":"BOOL","boolean":true}',false,'邀请码成员自动确认');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('ai.drafts','AI 草稿','companion','OBJECT','[]','["PLATFORM"]','OBJECT_STRICT','{"kind":"OBJECT","fields":[{"key":"news","value":"true"},{"key":"cards","value":"true"},{"key":"grading","value":"true"},{"key":"weeklyReport","value":"true"},{"key":"humanApproval","value":"true"}]}','{"kind":"OBJECT","fields":[{"key":"news","value":"true"},{"key":"cards","value":"true"},{"key":"grading","value":"true"},{"key":"weeklyReport","value":"true"},{"key":"humanApproval","value":"true"}]}',false,'AI 草稿');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('digest.schedule','周报时间','identity','OBJECT','[]','["PLATFORM","USER"]','OVERRIDE','{"kind":"OBJECT","fields":[{"key":"weekday","value":"7"},{"key":"time","value":"19:00"},{"key":"timezone","value":"Asia/Shanghai"}]}','{"kind":"OBJECT","fields":[{"key":"weekday","value":"7"},{"key":"time","value":"19:00"},{"key":"timezone","value":"Asia/Shanghai"}]}',false,'周报时间');
INSERT INTO policy_keys (`key`,label,feature,value_type,options,allowed_scopes,strictest,minor_default,adult_default,platform_locked,description) VALUES ('cs.softPrompt','浏览商品客服提示','organizations','BOOL','[]','["PLATFORM"]','AND','{"kind":"BOOL","boolean":false}','{"kind":"BOOL","boolean":true}',false,'浏览商品客服提示');
INSERT INTO regions(code,parent_code,name,enabled,version,created_at,updated_at) VALUES ('CN',NULL,'中国',true,1,NOW(3),NOW(3)),('CN-BJ','CN','北京',true,1,NOW(3),NOW(3));
INSERT INTO ops_digest_settings(`key`,enabled,`time`,timezone,channels,recipient_admin_ids,version,updated_at) VALUES ('OPS',false,'08:00','Asia/Shanghai',JSON_ARRAY('EMAIL'),JSON_ARRAY(),1,NOW(3));
