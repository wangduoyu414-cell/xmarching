#!/usr/bin/env node
/**
 * Read-only inventory before/after the private registration-photo rollout.
 * Does not require the new publication column. Same-file logo references are
 * candidates for authorization review, not proof of an automatic copy.
 * No object keys, URLs, names, contact details, descriptions or consent text
 * are selected. This cannot discover separately copied objects or CDN caches.
 */
import { isMain, runCheck } from './read-only-check.mjs';

const id = (value) =>
  value == null ? null : /^[0-9A-HJKMNP-TV-Z]{26}$/.test(value) ? value : 'INVALID_ID';
const kind = (value, allowed) => (allowed.includes(value) ? value : 'OTHER');

export function assessRegistrationPhotos(photos, logos) {
  const records = photos.map((row) => {
    const bucket = kind(row.bucket, ['PUBLIC', 'PRIVATE']);
    const purpose = kind(row.purpose, ['AVATAR', 'REGISTRATION_ATTACHMENT']);
    const owner = kind(row.ownerMatch, ['MATCH', 'MISMATCH', 'MISSING']);
    const status = kind(row.fileStatus, ['READY', 'PENDING', 'DELETED']);
    const image = kind(row.imageType, ['JPEG', 'PNG']);
    const type = !row.existingFileId
      ? 'FILE_MISSING'
      : bucket === 'PUBLIC'
        ? purpose === 'AVATAR'
          ? 'LEGACY_PUBLIC_AVATAR'
          : 'PUBLIC_OTHER'
        : bucket === 'PRIVATE' && purpose === 'REGISTRATION_ATTACHMENT'
          ? 'PRIVATE_REGISTRATION_ATTACHMENT'
          : 'OTHER_FILE';
    const issues = [];
    if (type !== 'PRIVATE_REGISTRATION_ATTACHMENT') issues.push(type);
    if (row.existingFileId) {
      if (owner !== 'MATCH') issues.push('OWNER_MISMATCH');
      if (status !== 'READY') issues.push('FILE_NOT_READY');
      if (image === 'OTHER') issues.push('UNSUPPORTED_IMAGE');
    }
    return {
      type: 'REGISTRATION_PHOTO',
      registrationId: id(row.registrationId),
      targetType: kind(row.targetType, ['EVENT', 'TRAINING']),
      targetId: id(row.targetId),
      teamId: id(row.teamId),
      fileId: id(row.fileId),
      fileType: type,
      bucket,
      purpose,
      ownerType: kind(row.ownerType, ['USER', 'ADMIN']),
      ownerMatch: owner,
      fileStatus: status,
      imageType: image,
      issues,
    };
  });
  const references = logos.map((row) => ({
    type: 'TEAM_LOGO_REFERENCE',
    teamId: id(row.teamId),
    fileId: id(row.fileId),
    visibility: kind(row.visibility, ['PUBLISHED', 'DRAFT', 'DELETED']),
  }));
  const summary = {
    type: 'SUMMARY',
    registrationsWithPhoto: records.length,
    distinctReferencedFiles: new Set(records.map((row) => row.fileId)).size,
    privateRegistrationPhotos: records.filter(
      (row) => row.fileType === 'PRIVATE_REGISTRATION_ATTACHMENT',
    ).length,
    legacyPublicAvatars: records.filter((row) => row.fileType === 'LEGACY_PUBLIC_AVATAR').length,
    otherPublicPhotos: records.filter((row) => row.fileType === 'PUBLIC_OTHER').length,
    missingFiles: records.filter((row) => row.fileType === 'FILE_MISSING').length,
    registrationsRequiringReview: records.filter((row) => row.issues.length).length,
    teamLogoReferences: references.length,
    publishedTeamLogoReferences: references.filter((row) => row.visibility === 'PUBLISHED').length,
  };
  return { records, references, summary, passed: !summary.registrationsRequiringReview && !references.length };
}

export async function checkRegistrationPhotos(select, log = console.log) {
  const photos = await select`
    SELECT r.id AS registrationId,r.target_type AS targetType,r.target_id AS targetId,
      r.team_id AS teamId,r.team_photo_file_id AS fileId,f.id AS existingFileId,
      f.bucket,f.purpose,f.owner_type AS ownerType,f.status AS fileStatus,
      CASE WHEN f.id IS NULL THEN 'MISSING'
        WHEN f.owner_type='USER' AND f.owner_id=r.user_id THEN 'MATCH'
        ELSE 'MISMATCH' END AS ownerMatch,
      CASE WHEN f.mime='image/jpeg' THEN 'JPEG'
        WHEN f.mime='image/png' THEN 'PNG' ELSE 'OTHER' END AS imageType
    FROM registrations r
    LEFT JOIN files f ON f.id=r.team_photo_file_id
    WHERE r.team_photo_file_id IS NOT NULL
    ORDER BY r.id`;
  const logos = await select`
    SELECT t.id AS teamId,t.logo_file_id AS fileId,
      CASE WHEN t.deleted_at IS NOT NULL THEN 'DELETED' ELSE t.status END AS visibility
    FROM teams t
    WHERE t.logo_file_id IS NOT NULL AND EXISTS (
      SELECT r.id FROM registrations r WHERE r.team_photo_file_id=t.logo_file_id
    )
    ORDER BY t.id`;
  const report = assessRegistrationPhotos(photos, logos);
  for (const row of [...report.records, ...report.references, report.summary]) log(JSON.stringify(row));
  // 1 means manual review remains; it does not authorize migration or takedown.
  return report.passed ? 0 : 1;
}

if (isMain(import.meta.url)) process.exitCode = await runCheck(checkRegistrationPhotos);
