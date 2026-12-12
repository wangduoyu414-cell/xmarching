import 'reflect-metadata';
import { validateSync } from 'class-validator';
import { CloudTrackCreateDto } from '../src/domain/courses/cloud-band.dto';
import { ChallengeInputDto, ChallengePatchDto } from '../src/domain/ecosystem/learning.dto';

function invalid(record: object, key: string, value: unknown) {
  return validateSync(Object.assign(record, { [key]: value })).some(
    (issue) => issue.property === key,
  );
}

describe('云合奏可选字段与范围', () => {
  it.each([undefined, null, 40, 80, 240])('允许留空或合法速度 %s', (bpm) => {
    for (const dto of [new ChallengeInputDto(), new ChallengePatchDto()])
      expect(invalid(dto, 'bpm', bpm)).toBe(false);
  });
  it.each([39, 241, 90.25, '80'])('创建与更新均拒绝速度 %s', (bpm) => {
    for (const dto of [new ChallengeInputDto(), new ChallengePatchDto()])
      expect(invalid(dto, 'bpm', bpm)).toBe(true);
  });
  it.each([undefined, -5000, 0, 5000])('兼容无建议及边界值 %s', (offset) => {
    expect(invalid(new CloudTrackCreateDto(), 'suggestedOffsetMs', offset)).toBe(false);
  });
  it.each([-5001, 5001, -0.2])('拒绝错误偏移量 %s', (offset) => {
    expect(invalid(new CloudTrackCreateDto(), 'suggestedOffsetMs', offset)).toBe(true);
  });
});
