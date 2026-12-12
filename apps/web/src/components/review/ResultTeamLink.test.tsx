import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ResultTeamLink } from './ResultTeamLink';

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

it('name-only teams remain readable without linking to an unpublished profile', () => {
  const html = renderToStaticMarkup(
    <ResultTeamLink team={{ slug: 'private', publicProfile: false }}>Private name</ResultTeamLink>,
  );
  expect(html).toContain('Private name');
  expect(html).not.toContain('href');
});

it('independently public profiles and legacy responses retain team navigation', () => {
  for (const publicProfile of [true, undefined]) {
    const html = renderToStaticMarkup(
      <ResultTeamLink team={{ slug: 'public', publicProfile }}>Public name</ResultTeamLink>,
    );
    expect(html).toContain('href="/teams/public"');
  }
});
