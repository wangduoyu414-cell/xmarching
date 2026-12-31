import { Alert, Button, Popconfirm } from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { request } from '../management/model';
import { useApiErrorHandler } from '../errors';

const path = 'registrations/{id}/checklist';
type Checklist = Schemas['RegistrationChecklistDto'];
export function RegistrationChecklist({ id, owner }: { id: string; owner: string }) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient(),
    error = useApiErrorHandler();
  const queryKey = ['registrations', id, 'checklist', owner];
  const state = useQuery({
    queryKey,
    queryFn: () => request<Checklist>('get', path, { keys: { id } }),
    retry: false,
  });
  const repair = useMutation({
    mutationFn: () => request<Checklist>('post', path, { keys: { id }, body: {} }),
    onSuccess: (data) => cache.setQueryData(queryKey, data),
    onError: (e) => error(e),
  });
  if (state.isError)
    return (
      <Alert
        type="warning"
        message={pick(['未能读取赛期清单状态', 'Checklist status unavailable'])}
        action={<Button onClick={() => void state.refetch()}>{pick(['刷新', 'Refresh'])}</Button>}
      />
    );
  const task = state.data;
  if (!task || task.status === 'NONE' || task.status === 'SKIPPED') return null;
  if (task.status === 'DONE')
    return (
      <Alert type="success" showIcon message={pick(['赛期清单已生成', 'Season checklist ready'])} />
    );
  if (task.status === 'PENDING')
    return (
      <Alert
        type="info"
        message={pick(['报名审核已通过，赛期清单等待生成', 'Approved. Checklist queued.'])}
        action={<Button onClick={() => void state.refetch()}>{pick(['刷新', 'Refresh'])}</Button>}
      />
    );
  return (
    <Alert
      type="warning"
      showIcon
      message={pick(['审核已通过，赛期清单未生成', 'Approved. Checklist creation failed.'])}
      description={
        task.missingTemplates
          ? pick([
              '暂无启用的模板。启用模板后刷新，即可补办清单。',
              'Enable a template, then refresh to retry.',
            ])
          : task.retryable
            ? pick([
                '请核对已启用的模板及前置项后补办。',
                'Check active templates and dependencies before retrying.',
              ])
            : pick([
                '请核对服务开关和原报名乐团。',
                'Check service availability and the original team.',
              ])
      }
      action={
        task.missingTemplates ? (
          <Button onClick={() => void state.refetch()}>{pick(['刷新', 'Refresh'])}</Button>
        ) : task.retryable && can('registration:process') ? (
          <Popconfirm
            title={pick(['按当前启用的模板补办赛期清单？', 'Generate using current templates?'])}
            onConfirm={() => repair.mutateAsync()}
          >
            <Button loading={repair.isPending}>{pick(['补办清单', 'Retry checklist'])}</Button>
          </Popconfirm>
        ) : undefined
      }
    />
  );
}

type Policy = Schemas['EventChecklistPolicyDto'];
export function EventChecklistPolicy({ id, owner }: { id: string; owner: string }) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient(),
    error = useApiErrorHandler();
  const queryKey = ['event-checklist-policy', owner, id];
  const route = 'events/{id}/checklist-policy';
  const state = useQuery({
    queryKey,
    queryFn: () => request<Policy>('get', route, { keys: { id } }),
    retry: false,
  });
  const update = useMutation({
    mutationFn: (body: Policy) => request<Policy>('patch', route, { keys: { id }, body }),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
      void cache.invalidateQueries({ queryKey: ['registrations'] });
    },
    onError: (e) => {
      error(e);
      void state.refetch();
    },
  });
  const current = state.data;
  if (!current)
    return state.isError ? (
      <Alert
        type="warning"
        message={pick(['未能读取清单设置', 'Checklist settings unavailable'])}
        action={<Button onClick={() => void state.refetch()}>{pick(['重试', 'Retry'])}</Button>}
      />
    ) : null;
  const warning =
    current.serviceEnabled === false
      ? pick([
          '配套服务已停用，审核通过后不会生成清单。',
          'The matching service is off. Approval will not generate a checklist.',
        ])
      : current.templatesReady === false
        ? pick([
            '暂无启用的清单模板。开启自动生成后，缺少模板的报名仍可通过审核，启用模板后可补办。',
            'No active templates. With automatic generation on, approvals still proceed and can be retried once a template is active.',
          ])
        : null;
  const action = current.enabled
    ? pick(['停止自动生成', 'Turn off'])
    : pick(['开启自动生成', 'Turn on']);
  return (
    <details className="registration-policy" key={id}>
      <summary className="xm-disclosure">
        <span>{pick(['赛期清单', 'Event checklist'])}</span>
        <strong>
          {current.enabled && warning
            ? pick(['自动生成待配置', 'Setup required'])
            : current.enabled
              ? pick(['自动生成已开启', 'Automatic generation on'])
              : pick(['自动生成未开启', 'Automatic generation off'])}
        </strong>
      </summary>
      <Alert
        type={warning ? 'warning' : current.enabled ? 'success' : 'info'}
        showIcon
        message={
          warning ??
          (current.enabled
            ? pick(['本场审核通过后自动生成赛期清单', 'Automatic checklist enabled'])
            : pick(['本场未开启赛期清单自动生成', 'Automatic checklist off']))
        }
        description={pick([
          '需启用配套服务和清单模板。仅对之后通过的报名生效，旧清单保留。',
          'Requires matching and active templates. Applies to future approvals. Existing checklists are preserved.',
        ])}
        action={
          can('event:write') ? (
            <Popconfirm
              title={action + pick(['？', '?'])}
              description={current.enabled ? undefined : warning}
              onConfirm={() =>
                update.mutateAsync({ version: current.version, enabled: !current.enabled })
              }
            >
              <Button
                disabled={!current.enabled && current.serviceEnabled === false}
                loading={update.isPending}
              >
                {action}
              </Button>
            </Popconfirm>
          ) : undefined
        }
      />
    </details>
  );
}
