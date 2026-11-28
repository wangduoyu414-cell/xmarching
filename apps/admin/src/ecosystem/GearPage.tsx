import { useState } from 'react';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, Card, Tabs } from 'antd';
import { useI18n } from '../i18n';
import { ReferenceSelect } from '../management/Fields';
import { ResourceTable } from '../management/Resources';
const permission = 'ecosystem_gear:write';
export function GearPage() {
  const { pick } = useI18n();
  const [team, setTeam] = useState('');
  return (
    <PageContainer title={pick(['装备库与装备墙', 'Equipment library and team gear'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '在用数量按公开乐团去重统计。合并保留目标型号资料并迁移关联；不同品牌不能合并。',
          'Usage counts distinct public teams. Merging keeps the destination details and moves links; different brands cannot be merged.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'models',
            label: pick(['装备型号', 'Equipment models']),
            children: (
              <ResourceTable
                resource={{
                  list: 'gear-models',
                  detail: 'gear-models/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['name', 'categoryCode', 'brandOrgId', 'teamCount', 'status'],
                  filters: ['q', 'category', 'status'],
                  labels: {
                    categoryCode: ['分类代码', 'Category code'],
                    brandOrgId: ['制造品牌', 'Manufacturer'],
                    teamCount: ['在用乐团数', 'Teams using'],
                    imageFileIds: ['产品图片', 'Product images'],
                    model3dFileId: ['三维模型（GLB）', '3D model (GLB)'],
                  },
                  actions: [
                    {
                      title: ['发布', 'Publish'],
                      route: 'gear-models/{id}/publish',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => ['DRAFT', 'HIDDEN'].includes(String(r.status)),
                      prepare: (r) => ({ version: r.version }),
                    },
                    {
                      title: ['下线', 'Take offline'],
                      route: 'gear-models/{id}/offline',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PUBLISHED',
                      prepare: (r) => ({ version: r.version }),
                    },
                    {
                      title: ['合并重复型号', 'Merge duplicates'],
                      route: 'gear-models/{id}/merge',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status !== 'MERGED',
                      prepare: (r) => ({ entityType: 'GEAR', targetId: r.id }),
                      fields: ['sourceIds', 'reason'],
                    },
                  ],
                }}
                rowChildren={(r) => (
                  <Card title={pick(['经销与维修机构', 'Sellers and repairers'])}>
                    <ResourceTable
                      keys={{ id: String(r.id) }}
                      resource={{
                        list: 'gear-models/{id}/organizations',
                        write: permission,
                        idempotent: true,
                        columns: ['orgId', 'role'],
                        filters: [],
                        actions: [
                          {
                            title: ['移除关联', 'Remove link'],
                            route: 'org-gear/{relationId}',
                            method: 'delete',
                            permission,
                            idempotent: true,
                            keys: (v) => ({ relationId: String(v.id) }),
                          },
                        ],
                      }}
                    />
                  </Card>
                )}
              />
            ),
          },
          {
            key: 'categories',
            label: pick(['分类', 'Categories']),
            children: (
              <ResourceTable
                resource={{
                  list: 'gear-categories',
                  detail: 'gear-categories/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['code', 'name', 'parentCode', 'sectionCode', 'enabled'],
                  filters: ['q'],
                }}
              />
            ),
          },
          {
            key: 'walls',
            label: pick(['乐团装备墙', 'Team gear']),
            children: (
              <>
                <ReferenceSelect
                  resource="teams"
                  value={team}
                  onChange={(v) => setTeam(String(v ?? ''))}
                  labelText={pick(['选择乐团', 'Select a team'])}
                />
                {team && (
                  <ResourceTable
                    key={team}
                    keys={{ id: team }}
                    resource={{
                      list: 'teams/{id}/gear',
                      write: permission,
                      idempotent: true,
                      columns: ['gearName', 'sectionCode', 'sinceYear', 'status', 'verified'],
                      filters: ['status'],
                      actions: [
                        {
                          title: ['调整装备记录', 'Update equipment'],
                          route: 'team-gear/{recordId}',
                          method: 'patch',
                          permission,
                          idempotent: true,
                          keys: (r) => ({ recordId: String(r.id) }),
                          prepare: (r) => ({ version: r.version }),
                          fields: ['sectionCode', 'sinceYear', 'status'],
                        },
                        {
                          title: ['移除装备', 'Remove equipment'],
                          route: 'team-gear/{recordId}',
                          method: 'delete',
                          permission,
                          idempotent: true,
                          keys: (r) => ({ recordId: String(r.id) }),
                        },
                      ],
                    }}
                  />
                )}
              </>
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
