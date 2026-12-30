import { useMemo } from 'react';
import { Space, Table } from 'antd';
import { useI18n } from '../../i18n';
import { label, type Row } from '../model';
import { resultChanges } from '../resultChanges';
import { resultValue } from './resultValue';
import type { ResultNames } from './ResultTables';

export function ResultDiff({
  official,
  next,
  names,
  compareDraft,
}: {
  official: Row[];
  next: Row[];
  names: ResultNames;
  compareDraft?: boolean;
}) {
  const { pick, locale } = useI18n();
  const changes = useMemo(() => resultChanges(official, next), [official, next]);
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <strong>
        {pick(['本次变动', 'Changed entries'])} · {changes.length}
      </strong>
      <Table
        size="small"
        pagination={{ defaultPageSize: 6, hideOnSinglePage: true, responsive: true }}
        tableLayout="fixed"
        rowKey="key"
        scroll={{ x: 530 }}
        dataSource={changes}
        columns={[
          {
            title: pick(['组别 / 团队', 'Division / Team']),
            render: (_, c) => {
              const r = c.to ?? c.from;
              const teamId = String(r?.teamId ?? '');
              const code = String(r?.divisionCode ?? '');
              return (
                <span style={{ overflowWrap: 'anywhere' }}>
                  <strong>{names.teams.get(teamId) || teamId}</strong>
                  <div className="admin-meta">
                    {names.divisions.get(code) || code || pick(['不分组别', 'Overall'])}
                  </div>
                </span>
              );
            },
          },
          {
            title: compareDraft
              ? pick(['最新工作稿', 'Latest draft'])
              : pick(['当前公开', 'Public']),
            render: (_, c) =>
              c.from
                ? c.changed.map((k) => (
                    <div className="result-comparison" key={k}>
                      {label(k, locale)} {resultValue(k, c.from?.[k], locale, true)}
                    </div>
                  ))
                : pick(['新增', 'New']),
          },
          {
            title: compareDraft ? pick(['我的输入', 'My edits']) : pick(['本次提交', 'Proposed']),
            render: (_, c) =>
              c.to
                ? c.changed.map((k) => (
                    <div className="result-comparison" key={k}>
                      {label(k, locale)} {resultValue(k, c.to?.[k], locale, true)}
                    </div>
                  ))
                : pick(['将移除', 'Removed']),
          },
        ]}
      />
    </Space>
  );
}
