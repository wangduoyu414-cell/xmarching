import { GraphTools } from './GraphTools';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, Tabs } from 'antd';
import { useState } from 'react';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { ResourceTable, type Resource, type Action } from '../management/Resources';
import { ReferenceSelect } from '../management/Fields';
import { type Row } from '../management/model';

const graphWrite = 'ecosystem_graph:write',
  orgWrite = 'ecosystem_organizations:write';
const state = (
  list: string,
  write: string,
  action: string,
  title: Action['title'],
  states: string[],
): Action => ({
  route: list + '/{id}/' + action,
  method: 'post',
  permission: write,
  title,
  allowed: (r) => states.includes(String(r.status)),
  prepare: (r) => ({ version: r.version }),
  idempotent: true,
});
function catalog(list: string, columns: string[], write = graphWrite): Resource {
  return {
    list,
    detail: list + '/{id}',
    columns,
    write,
    idempotent: true,
    filters: ['q', 'status'],
    actions: [
      state(list, write, 'publish', ['发布', 'Publish'], ['DRAFT', 'HIDDEN']),
      state(list, write, 'offline', ['下线', 'Take offline'], ['PUBLISHED']),
    ],
  };
}
const people = catalog('people', ['displayName', 'visibility', 'isMinor', 'status', 'updatedAt']);
const shows = catalog('shows', ['title', 'teamId', 'seasonId', 'status', 'updatedAt']);
shows.actions!.push(
  {
    title: ['查看关联', 'View links'],
    route: 'shows/{id}/links',
    method: 'get',
    permission: 'ecosystem_graph:read',
    result: true,
  },
  {
    title: ['移除曲目', 'Remove music'],
    route: 'shows/{id}/music/remove',
    method: 'post',
    permission: graphWrite,
    idempotent: true,
  },
  {
    title: ['关联作品', 'Link work'],
    route: 'shows/{id}/works',
    method: 'post',
    permission: graphWrite,
    idempotent: true,
  },
  {
    title: ['关联曲目', 'Link music'],
    route: 'shows/{id}/music',
    method: 'post',
    permission: graphWrite,
    idempotent: true,
  },
);
const decisions = (list: string, states: string[]): Action[] => [
  ...(['confirm', 'reject'] as const).map((action) => ({
    title: (action === 'confirm' ? ['确认', 'Confirm'] : ['拒绝', 'Reject']) as Action['title'],
    route: list + '/{id}/' + action,
    method: 'post' as const,
    permission: graphWrite,
    idempotent: true,
    allowed: (r: Row) => states.includes(String(r.status)),
  })),
];
const credits: Resource = {
  list: 'credits',
  columns: ['showId', 'subjectType', 'subjectId', 'nameText', 'role', 'status'],
  write: graphWrite,
  idempotent: true,
  filters: ['status', 'scopeId'],
  createPreset: (filters) => ({ showId: filters.scopeId }),
  actions: decisions('credits', ['INVITED', 'DISPUTED']),
};
credits.actions!.push({
  title: ['标记争议', 'Dispute'],
  route: 'credits/{id}/dispute',
  method: 'post',
  permission: graphWrite,
  idempotent: true,
  allowed: (r) => ['INVITED', 'CONFIRMED'].includes(String(r.status)),
});
const mentors: Resource = {
  list: 'mentorships',
  columns: ['mentorPersonId', 'menteePersonId', 'sinceYear', 'status'],
  write: graphWrite,
  idempotent: true,
  filters: ['status'],
  actions: decisions('mentorships', ['PENDING']),
};
const orgs = catalog('orgs', ['name', 'type', 'regionCode', 'status', 'claimStatus'], orgWrite);

export function GraphTeamMembers() {
  const [teamId, select] = useState<unknown>();
  const { pick } = useI18n();
  const write = 'ecosystem_schools:write';
  return (
    <>
      <ReferenceSelect
        resource="teams"
        labelText={pick(['选择乐团', 'Choose team'])}
        value={teamId}
        onChange={select}
      />
      {typeof teamId === 'string' && teamId && (
        <ResourceTable
          key={teamId}
          keys={{ id: teamId }}
          resource={{
            list: 'schools/teams/{id}/members',
            detail: 'schools/members/{itemId}',
            write,
            idempotent: true,
            filters: ['status'],
            columns: ['userId', 'personId', 'role', 'sectionCode', 'fromYear', 'toYear', 'status'],
            actions: ['confirm', 'reject', 'remove'].map((action) => ({
              title: (
                {
                  confirm: ['确认', 'Confirm'],
                  reject: ['拒绝', 'Reject'],
                  remove: ['移出', 'Remove'],
                } as Record<string, Action['title']>
              )[action],
              route: 'schools/members/{id}/' + action,
              method: 'post',
              permission: write,
              keys: (r) => ({ id: String(r.id) }),
              idempotent: true,
              allowed: (r) =>
                action === 'remove'
                  ? r.status === 'CONFIRMED'
                  : ['PENDING', 'INVITED'].includes(String(r.status)),
            })),
          }}
        />
      )}
    </>
  );
}
function OrgMembers({ row }: { row: Row }) {
  return (
    <ResourceTable
      keys={{ orgId: String(row.id) }}
      resource={{
        list: 'orgs/{orgId}/members',
        detail: 'orgs/{orgId}/members/{id}',
        columns: ['userId', 'role', 'title', 'status'],
        write: orgWrite,
        idempotent: true,
        filters: ['status'],
        actions: [
          {
            title: ['撤销', 'Revoke'],
            route: 'orgs/{orgId}/members/{id}/revoke',
            method: 'post',
            permission: orgWrite,
            fields: [],
            prepare: (r) => ({ version: r.version }),
            idempotent: true,
            allowed: (r) => r.status === 'ACTIVE',
          },
        ],
      }}
    />
  );
}
export function GraphPage({ organizations = false }: { organizations?: boolean }) {
  const { pick } = useI18n(),
    { can, me } = useAuth();
  const tabs = organizations
    ? [
        {
          key: 'orgs',
          label: pick(['机构档案', 'Organizations']),
          children: (
            <ResourceTable resource={orgs} rowChildren={(row) => <OrgMembers row={row} />} />
          ),
        },
        {
          key: 'categories',
          label: pick(['服务品类', 'Categories']),
          children: (
            <ResourceTable
              resource={{
                list: 'org-categories',
                detail: 'org-categories/{id}',
                write: orgWrite,
                columns: ['code', 'name', 'parentCode', 'defaultLeadDays'],
                filters: ['q'],
                idempotent: true,
                createPreset: () => ({ defaultLeadDays: 14 }),
              }}
            />
          ),
        },
      ]
    : [
        {
          key: 'people',
          label: pick(['人物', 'People']),
          children: <ResourceTable resource={people} />,
        },
        {
          key: 'shows',
          label: pick(['节目', 'Shows']),
          children: (
            <ResourceTable
              resource={shows}
              rowChildren={(row) => (
                <ResourceTable resource={credits} initialFilters={{ scopeId: String(row.id) }} />
              )}
            />
          ),
        },
        {
          key: 'music',
          label: pick(['曲目', 'Music']),
          children: (
            <ResourceTable
              resource={catalog('music', [
                'title',
                'composer',
                'arranger',
                'rightsStatus',
                'status',
              ])}
            />
          ),
        },
        {
          key: 'credits',
          label: pick(['合作署名', 'Credits']),
          children: <ResourceTable resource={credits} />,
        },
        {
          key: 'mentors',
          label: pick(['师承', 'Mentorships']),
          children: <ResourceTable resource={mentors} />,
        },
        {
          key: 'sharing',
          label: pick(['分享海报', 'Share cards']),
          children: (
            <ResourceTable
              resource={{
                list: 'share-cards',
                columns: ['targetType', 'targetId', 'template', 'shareUrl', 'status', 'createdAt'],
                write: graphWrite,
                idempotent: true,
                createPreset: () => ({ targetType: 'TEAM', template: 'ARCHIVE' }),
                filters: ['targetType', 'targetId'],
              }}
            />
          ),
        },
        {
          key: 'verification',
          label: pick(['核验记录', 'Verification']),
          children: (
            <ResourceTable
              resource={{
                list: 'verify-codes',
                columns: ['code', 'targetType', 'targetId', 'status', 'createdAt'],
                filters: ['targetType', 'targetId', 'status'],
                actions: [
                  {
                    title: ['撤销核验', 'Revoke verification'],
                    route: 'verify-codes/{id}/revoke',
                    method: 'post',
                    permission: graphWrite,
                    idempotent: true,
                    allowed: (r) => r.status === 'ACTIVE',
                  },
                ],
              }}
            />
          ),
        },
        {
          key: 'disclosures',
          label: pick(['利益关系说明', 'Disclosures']),
          children: (
            <ResourceTable
              resource={{
                list: 'disclosures',
                detail: 'disclosures/{id}',
                columns: ['relationType', 'statement', 'public', 'startsAt', 'endsAt'],
                write: graphWrite,
                idempotent: true,
                filters: ['targetType', 'targetId'],
                createPreset: () => ({ public: false, targets: [] }),
              }}
            />
          ),
        },
        {
          key: 'seeds',
          label: pick(['种子名单', 'Seed programs']),
          children: (
            <ResourceTable
              resource={{
                list: 'seed-entries',
                detail: 'seed-entries/{id}',
                columns: ['program', 'targetType', 'targetId', 'status', 'owner', 'followUpAt'],
                write: graphWrite,
                idempotent: true,
                filters: ['status', 'category'],
                createPreset: () => ({
                  status: 'CANDIDATE',
                  program: 'ORG',
                  targetType: 'ORG',
                  owner: me?.id,
                }),
              }}
            />
          ),
        },
        {
          key: 'tools',
          label: pick(['补录与合并', 'Archive tools']),
          children: <GraphTools />,
        },
        {
          key: 'follows',
          label: pick(['关注记录', 'Follows']),
          children: (
            <ResourceTable
              resource={{
                list: 'follows',
                columns: ['targetType', 'targetId', 'level', 'createdAt'],
                filters: ['scopeId', 'targetType', 'targetId'],
              }}
            />
          ),
        },
        ...(can('ecosystem_schools:read')
          ? [
              {
                key: 'members',
                label: pick(['乐团成员', 'Members']),
                children: <GraphTeamMembers />,
              },
            ]
          : []),
      ];
  return (
    <PageContainer
      title={pick(
        organizations ? ['机构档案', 'Organizations'] : ['人物与节目档案', 'People and shows'],
      )}
    >
      {!organizations && (
        <Alert
          type="info"
          showIcon
          message={pick([
            '人物默认私密、草稿；未成年人和年龄未核实的人物不会公开展示。',
            'People start as private drafts. Minors and unverified ages stay private.',
          ])}
        />
      )}
      <Tabs key={organizations ? 'orgs' : 'archives'} destroyOnHidden items={tabs} />
    </PageContainer>
  );
}
