import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { navigationMemory } from './navigation-memory';
import { useTableReturn } from './useListReturn';

const { me } = vi.hoisted(() => ({ me: { id: 'a', permissions: ['event:read', 'event:write'] } }));
vi.mock('./auth', () => ({ useAuth: () => ({ me }) }));

function openList(scope = 'events:list') {
  const capture = vi.fn();
  function List() {
    const controls = useTableReturn(scope, { status: '', q: '' });
    capture(controls);
    return null;
  }
  renderToStaticMarkup(<List />);
  return capture.mock.calls[0][0] as ReturnType<
    typeof useTableReturn<{ status: string; q: string }>
  >;
}

describe('returning to an admin table', () => {
  beforeEach(() => {
    navigationMemory.clear();
    me.id = 'a';
    me.permissions = ['event:read', 'event:write'];
  });

  it('remembers the last opened row, submitted filters and page size on remount', () => {
    const events = openList();
    events.setFilters({ q: 'local search', status: 'ARCHIVED' });
    events.setPage(3, 50);
    events.rememberRow('event-8');
    const restored = openList();
    expect(restored).toMatchObject({
      page: 3,
      pageSize: 50,
      anchor: 'event-8',
      filters: { q: 'local search', status: 'ARCHIVED' },
    });
    expect(openList('daily-content:event')).toMatchObject({
      page: 1,
      anchor: undefined,
      filters: { q: '' },
    });
    restored.setPage(4);
    expect(openList()).toMatchObject({ page: 4, pageSize: 50, anchor: undefined });
    restored.rememberRow('event-9');
    restored.setFilters({ status: 'PUBLISHED' });
    expect(openList()).toMatchObject({
      page: 1,
      pageSize: 50,
      anchor: undefined,
      filters: { q: 'local search', status: 'PUBLISHED' },
    });
  });

  it('clears saved controls on account or permission change', () => {
    openList().setFilters({ q: 'private query' });
    me.permissions.reverse();
    expect(openList().filters.q).toBe('private query');
    me.permissions = ['event:read'];
    expect(openList().filters.q).toBe('');
    openList().rememberRow('event-8');
    me.id = 'b';
    expect(openList().anchor).toBeUndefined();
    me.id = 'a';
    expect(openList().anchor).toBeUndefined();
  });
});
