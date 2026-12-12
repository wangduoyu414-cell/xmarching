import { Space, Table } from 'antd';
import { useI18n } from '../../i18n';
import { label, type Row } from '../model';
import { resultChanges } from '../resultChanges';
import { resultValue } from './resultValue';

export function ResultDiff({ official, next }: { official: Row[]; next: Row[] }) {
  const { pick, locale } = useI18n();
  const changes = resultChanges(official, next);
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <strong>
        {pick(['本次变动', 'Changed entries'])} · {changes.length}
      </strong>
      <Table
        size="small"
        pagination={{ pageSize: 6, hideOnSinglePage: true }}
        rowKey="key"
        scroll={{ x: 530 }}
        dataSource={changes}
        columns={[
          {
            title: pick(['组别 / 团队', 'Division / Team']),
            render: (_, c) => <span style={{ overflowWrap: 'anywhere' }}>{c.key}</span>,
          },
          {
            title: pick(['当前公开', 'Public']),
            render: (_, c) =>
              c.from
                ? c.changed.map((k) => (
                    <div key={k}>
                      {label(k, locale)} {resultValue(k, c.from?.[k], locale)}
                    </div>
                  ))
                : pick(['新增', 'New']),
          },
          {
            title: pick(['本次提交', 'Proposed']),
            render: (_, c) =>
              c.to
                ? c.changed.map((k) => (
                    <div key={k}>
                      {label(k, locale)} {resultValue(k, c.to?.[k], locale)}
                    </div>
                  ))
                : pick(['将移除', 'Removed']),
          },
        ]}
      />
    </Space>
  );
}
