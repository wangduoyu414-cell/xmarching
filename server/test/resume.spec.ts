import {
  resumeFingerprint,
  resumeScope,
  resumeSourceFingerprint,
} from '../src/domain/ecosystem/resume-sources';
import { ResumeEntryDto } from '../src/domain/ecosystem/resume.dto';
const item: ResumeEntryDto = {
  key: 'CREDIT:1',
  id: '1',
  kind: 'CREDIT',
  title: 'Program',
  year: 2026,
  subjectId: 'show',
  role: 'PERFORMER',
  visibility: 'PUBLIC',
  version: 1,
  source: { type: 'CREDIT', id: '1', label: 'Confirmed', path: '/shows/show' },
};
test('privacy never exceeds its current limit', () => {
  expect(resumeScope('PUBLIC', 'TEAM')).toBe('TEAM');
  expect(resumeScope('TEAM', 'PRIVATE')).toBe('PRIVATE');
  expect(resumeScope('PRIVATE', 'PUBLIC')).toBe('PRIVATE');
});
test('exports bind names, facts and privacy while certificate evidence survives translation', () => {
  expect(resumeFingerprint('Name', [item])).not.toBe(
    resumeFingerprint('Name', [{ ...item, visibility: 'PRIVATE' }]),
  );
  expect(resumeSourceFingerprint(item)).toBe(
    resumeSourceFingerprint({
      ...item,
      title: '节目',
      source: { ...item.source, label: '确认署名' },
    }),
  );
  expect(resumeSourceFingerprint(item)).not.toBe(
    resumeSourceFingerprint({ ...item, role: 'DIRECTOR' }),
  );
  expect(resumeSourceFingerprint(item)).not.toBe(
    resumeSourceFingerprint({ ...item, source: { ...item.source, revision: 'corrected' } }),
  );
});
