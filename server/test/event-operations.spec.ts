import { broadcastPhase, broadcastUrl } from '../src/domain/ecosystem/event-operations';
test('broadcast phase has exact start and end boundaries', () => {
  const start = new Date('2027-07-01T00:00:00Z'),
    end = new Date(+start + 3600000);
  expect(broadcastPhase(start, end, new Date(+start - 1))).toBe('UPCOMING');
  expect(broadcastPhase(start, end, start)).toBe('ONGOING');
  expect(broadcastPhase(start, end, end)).toBe('ENDED');
});
test('public stream URLs require explicit HTTPS and reject credentials and fragments', () => {
  expect(broadcastUrl(null)).toBeNull();
  expect(broadcastUrl('https://cdn.example.test/live.m3u8')).toBe(
    'https://cdn.example.test/live.m3u8',
  );
  for (const url of [
    'javascript:alert(1)',
    '//cdn.example.test/live',
    'http://cdn.example.test/live',
    'https://user:secret@cdn.example.test/live',
    'https://cdn.example.test/live#token',
  ])
    expect(() => broadcastUrl(url)).toThrow();
});
