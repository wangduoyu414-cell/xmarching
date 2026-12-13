import { describe, expect, it, vi } from 'vitest';
import { createNavigationMemory, navigationOwner, resourceListScope } from './navigation-memory';

describe('ephemeral list return context', () => {
  it('isolates resource presets, parent records, entry points and explicit task scopes', () => {
    const scope = (path: string, id: string, status: string, key?: string) =>
      resourceListScope(path, 'teams/{id}/entries', { id }, { status, deleted: false }, key);
    const original = scope('/teams', 'a', 'ACTIVE');
    expect(original).toBe(
      resourceListScope(
        '/teams',
        'teams/{id}/entries',
        { id: 'a' },
        { deleted: false, status: 'ACTIVE' },
      ),
    );
    for (const other of [
      scope('/schools', 'a', 'ACTIVE'),
      scope('/teams', 'b', 'ACTIVE'),
      scope('/teams', 'a', 'PENDING'),
      scope('/teams', 'a', 'ACTIVE', 'task-1'),
    ])
      expect(other).not.toBe(original);
  });
  it('restores filters, page and row without coupling event scopes', () => {
    const memory = createNavigationMemory();
    const state = {
      page: 4,
      filters: { q: 'private leader name', status: 'SUBMITTED' },
      row: 'entry-7',
    };
    memory.write('admin-a', 'registrations:event-a', state);
    state.page = 9;
    expect(memory.read('admin-a', 'registrations:event-a')).toEqual({ ...state, page: 4 });
    expect(memory.read('admin-a', 'registrations:event-b')).toBeUndefined();
    expect(memory.read('admin-a', 'inquiries:event-a')).toBeUndefined();
  });
  it('drops all previous context after account, permission or logout changes', () => {
    const memory = createNavigationMemory();
    const a = navigationOwner({ id: 'a', permissions: ['read', 'write'] });
    const revoked = navigationOwner({ id: 'a', permissions: ['read'] });
    memory.write(a, 'inquiries', { page: 3, row: 'private-inquiry' });
    expect(memory.read(revoked, 'inquiries')).toBeUndefined();
    expect(memory.read(a, 'inquiries')).toBeUndefined();
    memory.write(a, 'inquiries', { page: 3 });
    expect(
      memory.read(navigationOwner({ id: 'b', permissions: ['read', 'write'] }), 'inquiries'),
    ).toBeUndefined();
    memory.clear();
    expect(memory.read(a, 'inquiries')).toBeUndefined();
  });
  it('permission ordering is stable and saved context expires', () => {
    expect(navigationOwner({ id: 'a', permissions: ['write', 'read'] })).toBe(
      navigationOwner({ id: 'a', permissions: ['read', 'write'] }),
    );
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    const memory = createNavigationMemory();
    memory.write('a', 'inbox', { page: 2 });
    clock.mockReturnValue(31 * 60_000);
    expect(memory.read('a', 'inbox')).toBeUndefined();
    clock.mockRestore();
  });
  it('returns to the selected event and its inbox without retaining editable operations content', () => {
    const memory = createNavigationMemory();
    memory.write('a', 'event-operations', { id: 'event-a' });
    memory.write('a', 'inbox:event-a', { page: 3, q: 'task title', anchor: 'task-7' });
    memory.write('a', 'inbox:event-b', { page: 1, q: '', anchor: undefined });
    expect(memory.read('a', 'event-operations')).toEqual({ id: 'event-a' });
    expect(memory.read('a', 'inbox:event-a')).toEqual({
      page: 3,
      q: 'task title',
      anchor: 'task-7',
    });
    memory.write('a', 'event-operations', { id: 'event-b' });
    expect(memory.read('a', 'inbox:event-b')).toEqual({ page: 1, q: '', anchor: undefined });
    expect(memory.read('b', 'event-operations')).toBeUndefined();
  });
  it('restores submitted article filters, paging and the opened row independently of other lists', () => {
    const memory = createNavigationMemory();
    const articleList = {
      tab: 'active',
      page: 4,
      pageSize: 50,
      filters: { q: 'draft heading', channel: 'NEWS', status: 'DRAFT' },
      anchor: 'article-8',
    };
    memory.write('a', 'articles:list', articleList);
    memory.write('a', 'inquiries', { page: 2 });
    expect(memory.read('a', 'articles:list')).toEqual(articleList);
    expect(memory.read('a-revoked', 'articles:list')).toBeUndefined();
  });
});
