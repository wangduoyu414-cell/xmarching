-- CreateTable
CREATE TABLE `annual_elections` (
    `id` CHAR(26) NOT NULL,
    `slug` VARCHAR(200) NOT NULL,
    `year` INTEGER NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `rules` TEXT NOT NULL,
    `categories` JSON NOT NULL,
    `committee_person_ids` JSON NOT NULL,
    `nomination_closes_at` DATETIME(3) NOT NULL,
    `review_closes_at` DATETIME(3) NOT NULL,
    `min_committee` INTEGER NOT NULL DEFAULT 1,
    `min_peers` INTEGER NOT NULL DEFAULT 1,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `annual_elections_slug_key`(`slug`),
    INDEX `annual_elections_status_year_idx`(`status`, `year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `election_nominations` (
    `id` CHAR(26) NOT NULL,
    `election_id` CHAR(26) NOT NULL,
    `category` VARCHAR(100) NOT NULL,
    `target_type` VARCHAR(20) NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `nominator_id` CHAR(26) NULL,
    `reason` TEXT NOT NULL,
    `citation` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `election_nominations_nominator_id_status_idx`(`nominator_id`, `status`),
    UNIQUE INDEX `election_nominations_election_id_category_target_type_target_key`(`election_id`, `category`, `target_type`, `target_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `election_peer_reviews` (
    `id` CHAR(26) NOT NULL,
    `nomination_id` CHAR(26) NOT NULL,
    `reviewer_id` CHAR(26) NULL,
    `role` VARCHAR(20) NOT NULL,
    `decision` VARCHAR(20) NOT NULL,
    `comment` TEXT NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `election_peer_reviews_reviewer_id_idx`(`reviewer_id`),
    UNIQUE INDEX `election_peer_reviews_nomination_id_reviewer_id_key`(`nomination_id`, `reviewer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `election_nominations` ADD CONSTRAINT `election_nominations_election_id_fkey` FOREIGN KEY (`election_id`) REFERENCES `annual_elections`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `election_peer_reviews` ADD CONSTRAINT `election_peer_reviews_nomination_id_fkey` FOREIGN KEY (`nomination_id`) REFERENCES `election_nominations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
