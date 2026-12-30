import { useQuery } from '@tanstack/react-query';
import { Alert, AutoComplete, Button, Flex, Form, Input, Select, Typography } from 'antd';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { homeworkError } from './homework-errors';
import { FieldGrid, eventTime } from '../events/EventFields';
import { useI18n, type AdminLocale } from '../i18n';
import { ReferenceSelect } from '../management/Fields';
import { display, request, type Row } from '../management/model';
import { useSearchReady } from '../management/option-search';
import {
  reviewRequired,
  scopeOf,
  sectionChoices,
  pickLearnerCount,
  switchScope,
  validAudience,
  type Draft,
  type Member,
  type Scope,
} from './homework-editor-model';

async function sectionsFor(teamId: string, locale: AdminLocale, signal: AbortSignal) {
  const members: Member[] = [];
  for (let page = 1; ; page++) {
    signal.throwIfAborted();
    const result = await call(() =>
      client.GET('/api/admin/v1/schools/teams/{id}/members', {
        params: { path: { id: teamId }, query: { status: 'CONFIRMED', page, pageSize: 100 } },
        signal,
        cache: 'no-store',
      }),
    );
    members.push(...result.items);
    if (!result.items.length || members.length >= result.total) break;
  }
  return sectionChoices(members, teamId, Date.now(), locale);
}

export function useRecipients(draft: Draft, base?: Draft) {
  const { me, can } = useAuth();
  const { pick, locale } = useI18n();
  const required = reviewRequired(draft, base);
  const scope = scopeOf(draft);
  const { scopeType } = draft;
  const id = draft.scopeId.trim();
  const camp = scopeType === 'CAMP';
  const ready = useSearchReady(id);
  const sectionReady = useSearchReady(draft.sectionCode ?? '');
  const lookup = can(camp ? 'ecosystem_learning:read' : 'team:read');
  const members = useQuery({
    queryKey: ['homework-sections', me?.id, id, locale],
    queryFn: ({ signal }) => sectionsFor(id, locale, signal),
    enabled: scopeType === 'SECTION' && !!id && ready && can('ecosystem_schools:read'),
    retry: false,
    gcTime: 0,
  });
  const group = useQuery({
    queryKey: ['homework-group', me?.id, camp, id, locale],
    queryFn: () => request<Row>('get', camp ? 'camps/{id}' : 'teams/{id}', { keys: { id } }),
    enabled: required && lookup && ready && !!id,
    retry: false,
  });
  const audience = useQuery({
    queryKey: ['homework-audience', me?.id, scope],
    queryFn: async ({ signal }) => {
      if (!scope) throw new Error(pick(['请先选择接收范围。', 'Choose the recipients first.']));
      const data = await call(() =>
        client.GET('/api/admin/v1/homework-audience', {
          params: { query: scope },
          signal,
          cache: 'no-store',
        }),
      );
      if (!validAudience(data))
        throw new Error(pick(['未收到有效人数，请重试。', 'Could not verify the roster. Retry.']));
      return data;
    },
    enabled: required && can('ecosystem_learning:write') && !!scope && ready && sectionReady,
    networkMode: 'always',
    refetchOnMount: 'always',
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
  });
  const name =
    group.isSuccess && group.data.id === id
      ? display(camp ? group.data.title : group.data.name, locale)
      : '';
  const section =
    members.data?.find((s) => s.value === scope?.sectionCode)?.label ?? scope?.sectionCode;
  const label = [
    name && name !== '—' ? name : id,
    camp
      ? pick(['全营', 'Entire camp'])
      : scopeType === 'SECTION'
        ? section
        : pick(['全团', 'Entire team']),
  ]
    .filter(Boolean)
    .join(' · ');
  const waiting = !ready || !sectionReady || audience.isFetching || audience.isPending;
  const preview =
    required && scope && !waiting && audience.isSuccess
      ? { scope, audience: audience.data }
      : undefined;
  return {
    required,
    preview,
    audience,
    label,
    waiting,
    lookup,
    members,
    scope,
    camp,
    campInfo:
      camp &&
      group.isSuccess &&
      group.data.id === id &&
      typeof group.data.startAt === 'string' &&
      typeof group.data.endAt === 'string'
        ? { startAt: group.data.startAt, endAt: group.data.endAt }
        : undefined,
  };
}

type RecipientsProps = {
  draft: Draft;
  base?: Draft;
  update: (fields: Partial<Draft>) => void;
  recipients: ReturnType<typeof useRecipients>;
};

export function HomeworkRecipients({ draft, base, update, recipients }: RecipientsProps) {
  const { pick } = useI18n();
  const { preview, label, scope, required, audience, waiting, lookup, members, camp, campInfo } =
    recipients;
  const scopeLabel = camp ? pick(['学习营', 'Camp']) : pick(['乐团', 'Team']);
  const sectionLabel = pick(['声部', 'Section']);
  const chooseGroup = (value: unknown) =>
    update({ scopeId: String(value ?? ''), sectionCode: undefined });
  return (
    <>
      <FieldGrid>
        <Form.Item required label={pick(['接收范围', 'Recipients'])}>
          <Select<Scope['scopeType']>
            aria-label={pick(['接收范围', 'Recipients'])}
            value={draft.scopeType}
            disabled={(base?.scopeType === 'SECTION' && draft.scopeType === 'SECTION') || undefined}
            options={[
              {
                value: 'TEAM',
                label: pick(['全团', 'Entire team']),
                disabled: base?.scopeType === 'SECTION',
              },
              { value: 'SECTION', label: pick(['指定声部', 'One section']) },
              {
                value: 'CAMP',
                label: pick(['全营', 'Entire camp']),
                disabled: base?.scopeType === 'SECTION',
              },
            ]}
            onChange={(type) => update(switchScope(draft, type))}
          />
        </Form.Item>
        <Form.Item required label={lookup ? scopeLabel : pick(['乐团编号', 'Team ID'])}>
          {lookup ? (
            <ReferenceSelect
              key={camp ? 'camp' : 'team'}
              resource={camp ? 'camps' : 'teams'}
              labelText={scopeLabel}
              value={draft.scopeId || undefined}
              onChange={chooseGroup}
            />
          ) : (
            <Input
              aria-label={pick(['乐团编号', 'Team ID'])}
              maxLength={64}
              value={draft.scopeId}
              onChange={(e) => chooseGroup(e.target.value)}
            />
          )}
        </Form.Item>
      </FieldGrid>
      {draft.scopeType === 'SECTION' && (
        <Form.Item
          required
          label={sectionLabel}
          extra={
            members.isError
              ? pick([
                  '声部列表读取失败。可输入准确的声部代码，按实际人数核对。',
                  'Could not list sections. Enter the exact code to check the count.',
                ])
              : undefined
          }
        >
          <AutoComplete
            aria-label={sectionLabel}
            disabled={!draft.scopeId.trim() || undefined}
            value={draft.sectionCode ?? ''}
            options={members.isSuccess ? members.data : []}
            placeholder={pick(['选择声部或输入声部代码', 'Choose a section or enter its code'])}
            filterOption={(input, option) =>
              String(option?.label).toLowerCase().includes(input.toLowerCase())
            }
            onChange={(value) => update({ sectionCode: value })}
            allowClear
          />
        </Form.Item>
      )}
      {required && scope && (
        <Flex vertical gap={8} role="status" style={{ marginBottom: 14, overflowWrap: 'anywhere' }}>
          {waiting ? (
            <Typography.Text type="secondary">
              {pick(['正在核对人数…', 'Checking recipients…'])}
            </Typography.Text>
          ) : (
            <Alert
              showIcon
              type={audience.isError ? 'error' : preview?.audience.count ? 'success' : 'warning'}
              message={
                audience.isError
                  ? pick(['接收范围核对失败', 'Could not verify recipients'])
                  : preview?.audience.count
                    ? pick([
                        label + ' · ' + preview.audience.count + ' 人',
                        label + ' · ' + pickLearnerCount(preview.audience.count, false),
                      ])
                    : pick([
                        '当前范围没有有效学员，请检查名单或更换范围。',
                        'No eligible learners. Check the roster or change the scope.',
                      ])
              }
              description={
                audience.isError
                  ? homeworkError(audience.error, pick)
                  : campInfo
                    ? [campInfo.startAt, campInfo.endAt]
                        .map((time) =>
                          eventTime(time, 'Asia/Shanghai').slice(0, 16).replace('T', ' '),
                        )
                        .join(' – ') +
                      ' ' +
                      pick(['北京时间', 'Beijing time'])
                    : undefined
              }
              action={
                <Button size="small" onClick={() => void audience.refetch()}>
                  {pick(['重新核对', 'Recheck'])}
                </Button>
              }
            />
          )}
        </Flex>
      )}
    </>
  );
}
