import { it, expect } from 'vitest';
import { designChoice, designOptions, homeOrder } from './website-design';

it('keeps each homepage section exactly once, including on fallback', () => {
  for (const option of designOptions('design.homeOrder')!) {
    const order = homeOrder(option.value);
    expect([...order].sort()).toEqual(['education', 'news', 'review']);
    expect(order[0]).toBe(option.value === 'season' ? 'review' : option.value);
  }
  expect(homeOrder('unexpected')).toEqual(homeOrder('season'));
  expect(designChoice('design.palette', 'unexpected')?.value).toBe('stadium');
  expect(designChoice('design.corners', 'pine')?.value).toBe('standard');
  expect(designChoice('home.tagline', 'soft')).toBeUndefined();
});
