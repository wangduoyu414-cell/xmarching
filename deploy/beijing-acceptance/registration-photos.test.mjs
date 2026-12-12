import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reader } from './read-only-check.mjs';
import { assessRegistrationPhotos, checkRegistrationPhotos } from './check-registration-photos.mjs';

const id = (n) => '01K000000000000000000000' + String(n).padStart(2, '0');
const photo = (patch = {}) => ({
  registrationId: id(1),
  targetType: 'EVENT',
  targetId: id(2),
  teamId: id(3),
  fileId: id(4),
  existingFileId: id(4),
  bucket: 'PRIVATE',
  purpose: 'REGISTRATION_ATTACHMENT',
  ownerType: 'USER',
  ownerMatch: 'MATCH',
  fileStatus: 'READY',
  imageType: 'JPEG',
  ...patch,
});

function selectRows(photos = [], logos = []) {
  const queries = [];
  return {
    queries,
    select: reader({
      $queryRaw: async ([sql]) => {
        assert.match(sql, /^\s*SELECT\s/i);
        assert.doesNotMatch(sql, /\b(UPDATE|DELETE|INSERT|REPLACE|TRUNCATE|DROP|ALTER|CREATE|INTO)\b/i);
        assert.doesNotMatch(sql, /\b(object_key|original_name|alt|leader_name|leader_phone|leader_email|team_name|team_intro|publication|attachments)\b|\w\.\*/i);
        queries.push(sql);
        return sql.includes('FROM teams t') ? logos : photos;
      },
    }),
  };
}

test('photo inventory issues only static SELECTs, compares ownership in SQL and covers all logo references', async () => {
  const { select, queries } = selectRows([photo()]);
  const lines = [];
  assert.equal(await checkRegistrationPhotos(select, (line) => lines.push(line)), 0);
  assert.equal(queries.length, 2);
  assert.match(queries[0], /LEFT JOIN files f ON f.id=r.team_photo_file_id/);
  assert.match(queries[0], /f.owner_type='USER' AND f.owner_id=r.user_id/);
  assert.match(queries[1], /EXISTS/);
  assert.match(queries[1], /r.team_photo_file_id=t.logo_file_id/);
  assert.match(queries[1], /t.deleted_at IS NOT NULL/);
  assert.doesNotMatch(queries[1], /WHERE t.status/);
  assert.equal(JSON.parse(lines[0]).fileId, id(4));
  assert.equal(JSON.parse(lines.at(-1)).registrationsRequiringReview, 0);
});

test('legacy public avatars, other public images and missing files remain actionable without modifying records', async () => {
  const photos = [
    photo({ bucket: 'PUBLIC', purpose: 'AVATAR' }),
    photo({ registrationId: id(5), bucket: 'PUBLIC', purpose: 'CONTENT_IMAGE' }),
    photo({ registrationId: id(6), fileId: id(7), existingFileId: null, ownerMatch: 'MISSING' }),
  ];
  const original = structuredClone(photos);
  const report = assessRegistrationPhotos(photos, []);
  assert.equal(report.passed, false);
  assert.deepEqual(report.summary, {
    type: 'SUMMARY', registrationsWithPhoto: 3, distinctReferencedFiles: 2,
    privateRegistrationPhotos: 0, legacyPublicAvatars: 1, otherPublicPhotos: 1,
    missingFiles: 1, registrationsRequiringReview: 3, teamLogoReferences: 0,
    publishedTeamLogoReferences: 0,
  });
  assert.deepEqual(report.records.map((row) => row.issues), [
    ['LEGACY_PUBLIC_AVATAR'], ['PUBLIC_OTHER'], ['FILE_MISSING'],
  ]);
  assert.deepEqual(photos, original);
  assert.equal(await checkRegistrationPhotos(selectRows(photos).select, () => {}), 1);
});

test('private storage alone is insufficient: ownership, readiness, image type and logo references require review', () => {
  const bad = photo({ ownerType: 'ADMIN', ownerMatch: 'MISMATCH', fileStatus: 'PENDING', imageType: 'OTHER' });
  assert.deepEqual(assessRegistrationPhotos([bad], []).records[0].issues,
    ['OWNER_MISMATCH', 'FILE_NOT_READY', 'UNSUPPORTED_IMAGE']);
  assert.equal(assessRegistrationPhotos([photo({ purpose: 'AVATAR' })], []).passed, false);
  const report = assessRegistrationPhotos([photo(), photo({ registrationId: id(5) })], [
    { teamId: id(8), fileId: id(4), visibility: 'PUBLISHED' },
    { teamId: id(9), fileId: id(4), visibility: 'DRAFT' },
    { teamId: id(10), fileId: id(4), visibility: 'DELETED' },
  ]);
  assert.equal(report.passed, false);
  assert.equal(report.summary.distinctReferencedFiles, 1);
  assert.equal(report.summary.teamLogoReferences, 3);
  assert.equal(report.summary.publishedTeamLogoReferences, 1);
});

test('report projects only internal IDs, fixed types and counts even if a reader supplies extra private fields', async () => {
  const secret = 'private-person@example.test / https://private.test/photo 姓名';
  const { select } = selectRows([photo({
    leaderEmail: secret, teamIntro: secret, objectKey: secret, publication: { reference: secret },
    targetType: secret, ownerType: secret, imageType: secret, fileId: secret,
  })], [{ teamId: secret, fileId: id(4), visibility: secret, name: secret }]);
  const lines = [];
  assert.equal(await checkRegistrationPhotos(select, (line) => lines.push(line)), 1);
  assert.ok(lines.every((line) => !line.includes(secret)));
  assert.equal(JSON.parse(lines[0]).fileId, 'INVALID_ID');
  assert.equal(JSON.parse(lines[1]).visibility, 'OTHER');
});

test('empty inventory succeeds and emits a zero summary', async () => {
  const lines = [];
  assert.equal(await checkRegistrationPhotos(selectRows().select, (line) => lines.push(line)), 0);
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).registrationsWithPhoto, 0);
});
