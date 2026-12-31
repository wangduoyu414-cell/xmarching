import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { getMetadataStorage, validate } from 'class-validator';
import { LiveListQueryDto, LiveQueryDto } from '../src/domain/ecosystem/live.dto';

describe('LiveListQueryDto scope parameters (FR-62)', () => {
  test.each(['PLATFORM', 'SCHOOL', 'TEAM', 'CAMP'])(
    'accepts %s with a 64-character identifier',
    async (scopeType) => {
      const q = plainToInstance(LiveListQueryDto, { scopeType, scopeId: 'x'.repeat(64) });
      expect(await validate(q)).toEqual([]);
    },
  );

  test.each(['scopeType', 'scopeId'])('rejects repeated %s query parameters', async (key) => {
    const q = plainToInstance(LiveListQueryDto, {
      scopeType: 'TEAM',
      scopeId: 'team-a',
      [key]: ['TEAM', 'CAMP'],
    });
    expect((await validate(q)).map((e) => e.property)).toContain(key);
  });

  test('scopeType is narrowed to the live scope enum and scopeId capped at 64', async () => {
    const ok = plainToInstance(LiveListQueryDto, { scopeType: 'TEAM', scopeId: 'team-a' });
    expect(await validate(ok)).toEqual([]);
    const bad = plainToInstance(LiveListQueryDto, { scopeType: 'REGION', scopeId: 'team-a' });
    expect((await validate(bad)).map((e) => e.property)).toContain('scopeType');
    const long = plainToInstance(LiveListQueryDto, {
      scopeType: 'CAMP',
      scopeId: 'x'.repeat(65),
    });
    expect((await validate(long)).map((e) => e.property)).toContain('scopeId');
  });

  test('LiveQueryDto itself declares no scope fields; only LiveListQueryDto does', async () => {
    // Attendance/message lists use LiveQueryDto. Note the generic
    // PlanListQueryDto base already carries plain string scopeType/scopeId
    // fields, so this asserts own declarations (and the enum narrowing
    // above), not their absence from the inherited wire parameters.
    const ownProps = (ctor: new (...args: never[]) => object) =>
      new Set(
        getMetadataStorage()
          .getTargetValidationMetadatas(ctor, '', true, false)
          .filter((m) => m.target === ctor)
          .map((m) => m.propertyName),
      );
    expect(ownProps(LiveQueryDto)).toContain('sessionId');
    expect(ownProps(LiveQueryDto)).not.toContain('scopeType');
    expect(ownProps(LiveQueryDto)).not.toContain('scopeId');
    expect(ownProps(LiveListQueryDto)).toContain('scopeType');
    expect(ownProps(LiveListQueryDto)).toContain('scopeId');
    // The enum restriction applies only to the new DTO: the base DTO still
    // accepts any string scopeType (pre-existing PlanListQueryDto field).
    const base = plainToInstance(LiveQueryDto, { scopeType: 'REGION' });
    expect((await validate(base)).map((e) => e.property)).not.toContain('scopeType');
  });
});
