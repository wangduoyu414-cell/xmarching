import { SearchOutlined, CheckOutlined } from '@ant-design/icons';
import { Input, Modal, type InputRef } from 'antd';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import type { Workspace } from './navigation';
import { workspaceMatches } from './search';

export function WorkspaceSearch({
  groups,
  active,
  compact,
}: {
  groups: Workspace[];
  active?: string;
  compact: boolean;
}) {
  const { pick } = useI18n();
  const navigate = useNavigate();
  const input = useRef<InputRef>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, select] = useState(0);
  const { can } = useAuth();
  const results = workspaceMatches(groups, query, can);
  const selected = Math.max(0, Math.min(index, results.length - 1));
  const title = pick(['查找功能', 'Find a page']);
  const show = () => {
    setQuery('');
    select(0);
    setOpen(true);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() !== 'k' ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        e.defaultPrevented ||
        e.isComposing
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return;
      if (
        document.querySelector(
          'dialog[open], .ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open',
        )
      )
        return;
      e.preventDefault();
      show();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (open)
      document.getElementById(listId + '-' + selected)?.scrollIntoView({ block: 'nearest' });
  }, [listId, open, selected, query]);
  const choose = (path: string) => {
    setOpen(false);
    navigate(path);
  };
  return (
    <>
      <button
        type="button"
        className="admin-find"
        title={title}
        aria-label={title}
        aria-keyshortcuts="Control+k Meta+k"
        onClick={show}
      >
        <SearchOutlined />
        <span>{compact ? pick(['找功能', 'Find']) : title}</span>
        {!compact && (
          <kbd>
            {typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
              ? '⌘ K'
              : 'Ctrl K'}
          </kbd>
        )}
      </button>
      <Modal
        destroyOnHidden
        open={open}
        title={title}
        onCancel={() => setOpen(false)}
        footer={null}
        afterOpenChange={(visible) => {
          if (visible) input.current?.focus();
        }}
        className="admin-find-dialog"
      >
        <Input
          size="large"
          ref={input}
          allowClear
          value={query}
          prefix={<SearchOutlined />}
          placeholder={pick([
            '搜索页面或操作，例如“发榜”',
            'Search for a page or task, e.g. “results”',
          ])}
          role="combobox"
          aria-label={title}
          aria-controls={listId}
          aria-expanded={open}
          aria-activedescendant={results.length ? listId + '-' + selected : undefined}
          onChange={(e) => {
            setQuery(e.target.value);
            select(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !results.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              select(
                (selected + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length,
              );
            }
            if (e.key === 'Enter' && !e.repeat) {
              e.preventDefault();
              choose(results[selected].path);
            }
          }}
        />
        <div className="admin-find-list" role="listbox" id={listId} aria-label={title}>
          {results.map((r, i) => (
            <button
              key={r.path}
              id={listId + '-' + i}
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={selected === i}
              onClick={() => choose(r.path)}
            >
              <strong>
                {pick(r.name)}
                {active === r.path && (
                  <span className="admin-found-here">
                    <CheckOutlined aria-hidden />
                    {pick(['当前页', 'Current page'])}
                  </span>
                )}
              </strong>
              {pick(r.section) !== pick(r.name) && <small>{pick(r.section)}</small>}
            </button>
          ))}
        </div>
        {!results.length && (
          <p role="status">
            {pick([
              '没有匹配的功能，请换一个关键词。',
              'No matching pages. Try a different keyword.',
            ])}
          </p>
        )}
      </Modal>
    </>
  );
}
