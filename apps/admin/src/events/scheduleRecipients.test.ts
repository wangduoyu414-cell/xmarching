import { describe, expect, it } from 'vitest';
import { scheduleRecipients } from './scheduleRecipients';
const old = { acknowledgedAt: null, notifiedAt: null };
const open = { ...old, canAcknowledge: true };
const confirmed = { ...old, acknowledgedAt: '2026-12-11T11:00:00Z', canAcknowledge: false };

describe('schedule recipients', () => {
  it('keeps confirmations separate and counts only unnotified, eligible entries for dispatch', () => {
    const sent = { ...open, notifiedAt: '2026-12-11T10:00:00Z' };
    const blocked = { ...old, canAcknowledge: false };
    expect(scheduleRecipients([old, open, sent, confirmed, blocked], 'PUBLISHED')).toEqual({
      readOnly: [old, blocked],
      pending: [open, sent],
      acknowledged: [confirmed],
      batchSize: 1,
    });
  });
  it.each(['DRAFT', 'ARCHIVED'])(
    'prevents dispatch when the event is %s even if a row is stale',
    (status) => {
      expect(scheduleRecipients([open, confirmed], status)).toEqual({
        readOnly: [open],
        pending: [],
        acknowledged: [confirmed],
        batchSize: 0,
      });
    },
  );
  it('retains the 50-recipient cap and the complete outstanding count', () => {
    const state = scheduleRecipients(
      Array.from({ length: 55 }, () => open),
      'PUBLISHED',
    );
    expect(state.batchSize).toBe(50);
    expect(state.pending).toHaveLength(55);
  });
});
