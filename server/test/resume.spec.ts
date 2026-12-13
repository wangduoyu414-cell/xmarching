import {
  resumeFingerprint,
  resumeScope,
  resumeSourceFingerprint,
} from '../src/domain/ecosystem/resume-sources';
import { ResumeEntryDto } from '../src/domain/ecosystem/resume.dto';
import { resumeYearLabel } from '../src/domain/ecosystem/resume-render';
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
test('poster and PDF labels include valid date ranges without changing signed records', () => {
  const entry = { ...item, kind: 'ALUMNI', year: 2020, toYear: 2026 };
  const hash = resumeFingerprint('Name', [entry]);
  expect(resumeYearLabel(entry)).toBe('2020–2026');
  expect(resumeFingerprint('Name', [entry])).toBe(hash);
  for (const toYear of [undefined, 2020, 2019, 2201, 2020.5]) {
    expect(resumeYearLabel({ year: 2020, toYear })).toBe('2020');
  }
  expect(resumeYearLabel({ year: 0, toYear: 2026 })).toBe('');
});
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
