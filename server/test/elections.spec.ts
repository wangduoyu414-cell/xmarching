import { electionQuorum, electionTransition } from '../src/domain/ecosystem/elections';
test('committee and peer quorum are separate, abstentions never fill either quota', () => {
  expect(
    electionQuorum(
      [
        { role: 'COMMITTEE', decision: 'RECOMMEND' },
        { role: 'COMMITTEE', decision: 'RECOMMEND' },
      ],
      1,
      1,
    ),
  ).toBe(false);
  expect(
    electionQuorum(
      [
        { role: 'COMMITTEE', decision: 'RECOMMEND' },
        { role: 'PEER', decision: 'ABSTAIN' },
      ],
      1,
      1,
    ),
  ).toBe(false);
  expect(
    electionQuorum(
      [
        { role: 'COMMITTEE', decision: 'RECOMMEND' },
        { role: 'PEER', decision: 'NOT_RECOMMEND' },
      ],
      1,
      1,
    ),
  ).toBe(true);
});
test('results cannot skip review or silently return to nomination', () => {
  expect(electionTransition('NOMINATING', 'PUBLISHED')).toBe(false);
  expect(electionTransition('REVIEW', 'PUBLISHED')).toBe(true);
  expect(electionTransition('PUBLISHED', 'NOMINATING')).toBe(false);
  expect(electionTransition('PUBLISHED', 'OFFLINE')).toBe(true);
});
