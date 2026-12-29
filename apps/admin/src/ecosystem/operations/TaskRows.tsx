import { Button, Checkbox, Tag, Typography } from 'antd';
import { Link } from 'react-router';
import { useAuth } from '../../auth';
import { formatDateTime } from '../../utils';
import { statusNames, taskActions, taskOrigin, type Task } from './tasks';

interface Props {
  rows: Task[];
  selected: Task[];
  editable: boolean;
  refreshing: boolean;
  owner: string;
  eventId?: string;
  onRemember: (id: string) => void;
  onSelect: (rows: Task[]) => void;
  onCommand: (rows: Task[]) => void;
}

export function TaskRows({
  rows,
  selected,
  editable,
  refreshing,
  owner,
  eventId,
  onRemember,
  onSelect,
  onCommand,
}: Props) {
  const { can } = useAuth();
  return (
    <table className="ops-queue" aria-label="运营待办">
      <thead>
        <tr>
          {editable && <th className="ops-check" aria-label="勾选" />}
          <th>事项与来源</th>
          <th className="ops-due">处理时限</th>
          <th className="ops-person">处理人</th>
          <th className="ops-action">下一步</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const origin = taskOrigin(row);
          const checked = selected.some((t) => t.id === row.id);
          const actions = taskActions([row]);
          const process = editable && actions.length > 0;
          const route =
            origin.path &&
            can(origin.permission) &&
            !(eventId && origin.path === '/ecosystem/event-operations');
          const taskLabel = actions.includes('REOPEN')
            ? '重新打开'
            : actions.includes('DONE')
              ? '处理'
              : '调整指派';
          return (
            <tr
              key={row.id}
              data-row-key={row.id}
              className={checked ? 'ops-selected' : undefined}
              onClick={() => onRemember(row.id)}
            >
              {editable && (
                <td className="ops-check">
                  <Checkbox
                    aria-label={'选择' + row.title}
                    checked={checked}
                    disabled={!process || refreshing}
                    onChange={(e) =>
                      onSelect(
                        e.target.checked
                          ? [...selected, row]
                          : selected.filter((t) => t.id !== row.id),
                      )
                    }
                  />
                </td>
              )}
              <td className="ops-item">
                <strong>{row.title}</strong>
                <div className="ops-meta">
                  <Tag color={row.priority >= 4 ? 'volcano' : undefined}>优先级 {row.priority}</Tag>
                  <span>{origin.label}</span>
                  {origin.id && (
                    <Typography.Text
                      type="secondary"
                      copyable={{ text: origin.id }}
                      title={origin.id}
                    >
                      尾号 {origin.id.slice(-6)}
                    </Typography.Text>
                  )}
                </div>
              </td>
              <td className="ops-due">
                <time dateTime={row.slaDueAt}>{formatDateTime(row.slaDueAt)}</time>
                <br />
                {row.overdue ? (
                  <Tag color="red">已超时</Tag>
                ) : (
                  <Typography.Text type="secondary">{statusNames[row.status]}</Typography.Text>
                )}
              </td>
              <td className="ops-person">
                <span className="ops-mobile-only">处理人 · </span>
                {row.assigneeName || (
                  <Typography.Text type={row.assigneeAdminId ? 'warning' : 'secondary'}>
                    {row.assigneeAdminId ? '原处理人不可用' : '未指派'}
                  </Typography.Text>
                )}
              </td>
              <td className="ops-action">
                <div>
                  {route && origin.path && (
                    <Link to={origin.path} state={{ source: 'inbox', owner, recordId: origin.id }}>
                      {row.refType === 'RESULTS_INQUIRY' ? '打开问询' : '查看来源'}
                    </Link>
                  )}
                  {process && (
                    <Button disabled={refreshing} onClick={() => onCommand([row])}>
                      {taskLabel}
                    </Button>
                  )}
                  {!route && !process && (
                    <Typography.Text type="secondary">
                      {row.status === 'OPEN' ? '只读' : statusNames[row.status]}
                    </Typography.Text>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
