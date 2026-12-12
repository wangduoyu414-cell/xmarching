import {
  handoffScope,
  sameSelection,
  shareableTurn,
} from '../src/domain/ecosystem/companion-handoff';

describe('explicit lesson sharing', () => {
  const scope = { sharedTurnIds: ['turn1', 'turn2'], recipientIds: ['teacher1'] };
  it('rejects legacy, empty, duplicate or malformed selections', () => {
    expect(handoffScope(scope)).toEqual({
      turns: scope.sharedTurnIds,
      recipients: scope.recipientIds,
    });
    for (const value of [undefined, null, [], [''], ['x', 'x'], [15], {}, ['a'.repeat(27)]]) {
      expect(handoffScope({ ...scope, sharedTurnIds: value })).toBeNull();
      expect(handoffScope({ ...scope, recipientIds: value })).toBeNull();
    }
    expect(
      handoffScope({ ...scope, recipientIds: Array.from({ length: 9 }, (_, i) => String(i)) }),
    ).toBeNull();
    expect(
      handoffScope({ ...scope, sharedTurnIds: Array.from({ length: 101 }, (_, i) => String(i)) }),
    ).toBeNull();
  });
  it('only shares finished turns and does not add later messages on a retry', () => {
    expect(['PENDING', 'RUNNING', 'FAILED', 'REDACTED'].some(shareableTurn)).toBe(false);
    expect(['ANSWERED', 'OUT_OF_SCOPE', 'NO_EVIDENCE'].every(shareableTurn)).toBe(true);
    expect(sameSelection(['t1', 't2'], ['t2', 't1'])).toBe(true);
    expect(sameSelection(['t1'], ['t1', 't2'])).toBe(false);
  });
});
