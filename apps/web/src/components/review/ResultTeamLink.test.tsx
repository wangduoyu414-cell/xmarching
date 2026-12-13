import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ResultTeamLink } from './ResultTeamLink';

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

it.each([{ slug: 'public', publicProfile: false }, { publicProfile: false }, {}])(
  'name-only teams remain readable without linking to a profile',
  (team) => {
    const html = renderToStaticMarkup(<ResultTeamLink team={team}>Private name</ResultTeamLink>);
    expect(html).toContain('Private name');
    expect(html).not.toContain('href');
  },
);

it('independently public profiles and legacy responses retain team navigation', () => {
  for (const publicProfile of [true, undefined]) {
    const html = renderToStaticMarkup(
      <ResultTeamLink team={{ slug: 'public', publicProfile }}>Public name</ResultTeamLink>,
    );
    expect(html).toContain('href="/teams/public"');
  }
});
