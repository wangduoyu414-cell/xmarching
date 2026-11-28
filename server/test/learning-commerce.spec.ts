import { addLearningMonths, iosWechat } from '../src/domain/courses/learning-grants';
describe('learning package boundaries', () => {
  test('calendar months clamp month end and retain UTC time', () => {
    expect(addLearningMonths(new Date('2028-01-31T08:30:00Z'), 1).toISOString()).toBe(
      '2028-02-29T08:30:00.000Z',
    );
    expect(addLearningMonths(new Date('2026-11-30T08:30:00Z'), 3).toISOString()).toBe(
      '2027-02-28T08:30:00.000Z',
    );
  });
  test('only iOS WeChat is classified for the default purchase restriction', () => {
    expect(iosWechat('iPhone MicroMessenger')).toBe(true);
    expect(iosWechat('Macintosh Mobile MicroMessenger')).toBe(true);
    expect(iosWechat('Android MicroMessenger')).toBe(false);
    expect(iosWechat('iPhone Safari')).toBe(false);
  });
});
