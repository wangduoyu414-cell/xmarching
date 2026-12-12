import { isValidElement, type ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import type { RouteObject } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { menuLeaves } from './menu';
import { lazyPage, shouldResetScroll } from './LazyPage';

const { createRouter, loaded, editorLoaded } = vi.hoisted(() => ({
  createRouter: vi.fn<(routes: RouteObject[]) => void>(),
  loaded: vi.fn(),
  editorLoaded: vi.fn(),
}));
vi.mock('react-router', () => ({ createBrowserRouter: createRouter }));
vi.mock('react-router/dom', () => ({ RouterProvider: () => null }));
vi.mock('antd', () => ({ Space: 'span', Spin: 'span' }));
vi.mock('@ant-design/pro-components', () => ({ PageContainer: 'section' }));
vi.mock('./content/RichTextEditor', () => {
  editorLoaded();
  return { RichTextEditor: ({ value }: { value?: string }) => <div>{value}</div> };
});
vi.mock('./api', () => ({ queryClient: {} }));
vi.mock('./auth', () => ({
  AuthProvider: () => null,
  RequireAuth: () => null,
  RequirePermission: () => 'forbidden',
}));
vi.mock('./i18n', () => ({ useI18n: () => ({ pick: (pair: string[]) => pair[0] }) }));
vi.mock('./ecosystem/OperationsPage', () => {
  loaded();
  return { OperationsPage: () => 'operations' };
});

async function html(node: ReactNode, onError = vi.fn()) {
  const stream = await renderToReadableStream(node, { onError });
  await stream.allReady;
  return new Response(stream).text();
}

describe('admin route loading', () => {
  it('preserves the menu, hidden routes and direct edit links without importing a forbidden page', async () => {
    await import('./App');
    const routes = createRouter.mock.calls[0][0];
    const leaves =
      routes[0].children?.flatMap((r) => r.children?.flatMap((c) => c.children ?? []) ?? []) ?? [];
    const permissions = new Map(menuLeaves().map((node) => [node.path, node.permission]));
    permissions.delete('/');
    permissions.set('/messages/:id', 'message:read');
    permissions.set('/articles/list/new', 'article:write');
    permissions.set('/articles/list/:id', 'article:read');
    permissions.set('/pages/:key', 'page:read');
    expect(leaves.some((r) => r.index)).toBe(true);
    expect(leaves.some((r) => r.path === '/account/security')).toBe(true);
    expect(leaves.some((r) => r.path === '*')).toBe(true);
    for (const [path, permission] of permissions) {
      const route = leaves.find((item) => item.path === path);
      const element = route?.element;
      if (!isValidElement<{ permission?: string }>(element)) throw new Error('Missing ' + path);
      expect(element.props.permission, path).toBe(permission);
    }
    expect(await html(leaves.find((r) => r.path === '/ecosystem/operations')!.element)).toContain(
      'forbidden',
    );
    expect(loaded).not.toHaveBeenCalled();
  });

  it('starts on first mount, reloads a failed import and caches a successful page with live props', async () => {
    function Content({ name }: { name: string }) {
      return <p>{name}</p>;
    }
    const load = vi.fn(async () => Content).mockRejectedValueOnce(new Error('offline'));
    const Page = lazyPage(load);
    expect(load).not.toHaveBeenCalled();
    const onError = vi.fn();
    await html(<Page name="first" />, onError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(await html(<Page name="second" />)).toContain('second');
    expect(await html(<Page name="third" />)).toContain('third');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('resets only a new pathname, preserving filters, anchors and history traversal', () => {
    expect(shouldResetScroll('/orders', '/members/users', '', 'PUSH')).toBe(true);
    expect(shouldResetScroll('/orders', '/orders', '', 'REPLACE')).toBe(false);
    expect(shouldResetScroll('/orders', '/messages', '#message', 'PUSH')).toBe(false);
    expect(shouldResetScroll('/orders', '/messages', '', 'POP')).toBe(false);
  });

  it('loads the results workspace and shared form modules without requesting the rich text editor', async () => {
    await import('./management/results/ResultsDesk');
    await import('./events/EventFields');
    await import('./management/Fields');
    const { RichTextEditor } = await import('./content/LazyRichTextEditor');
    expect(editorLoaded).not.toHaveBeenCalled();
    expect(await html(<RichTextEditor value="stored HTML" />)).toContain('stored HTML');
    expect(await html(<RichTextEditor value="updated HTML" />)).toContain('updated HTML');
    expect(editorLoaded).toHaveBeenCalledTimes(1);
  });
});
