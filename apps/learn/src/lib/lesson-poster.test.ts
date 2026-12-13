import { describe, expect, it } from 'vitest';
import { lessonPoster } from './lesson-poster';

describe('课时播放器封面', () => {
  const lessonCover = '/lesson.webp';
  const courseCover = '/course.webp';

  it('优先显示课时图，再尝试课程图，两张都不可用时保留无图画面', () => {
    const covers = { lessonCover, courseCover };
    expect(lessonPoster(covers, [])).toBe(lessonCover);
    expect(lessonPoster(covers, [lessonCover])).toBe(courseCover);
    expect(lessonPoster(covers, [lessonCover, courseCover])).toBeUndefined();
    expect(lessonPoster({ courseCover }, [])).toBe(courseCover);
    expect(lessonPoster({ lessonCover: ' ', courseCover }, [])).toBe(courseCover);
    expect(lessonPoster({}, [])).toBeUndefined();
  });

  it('目录稍后返回时可补上可用课程图，跳过已失败的相同地址', () => {
    const failed = [lessonCover];
    expect(lessonPoster({ lessonCover }, failed)).toBeUndefined();
    expect(lessonPoster({ lessonCover, courseCover: lessonCover }, failed)).toBeUndefined();
    expect(lessonPoster({ lessonCover, courseCover }, failed)).toBe(courseCover);
    expect(lessonPoster({ lessonCover: '/new.webp', courseCover }, failed)).toBe('/new.webp');
  });
});
