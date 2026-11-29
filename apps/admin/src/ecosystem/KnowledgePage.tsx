import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Input, Space, Tabs } from 'antd';
import { useState } from 'react';
import { ResourceTable } from '../management/Resources';
import { request } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';
const permission = 'ecosystem_knowledge:write';
export function KnowledgePage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    retry = useRetryKey();
  const [slug, setSlug] = useState(''),
    [sources, setSources] = useState(''),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  return (
    <PageContainer title={pick(['知识卡与专题', 'Knowledge cards and topics'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '知识卡须有公开作者署名和有效专家核对。编辑会清除旧核对；到期与来源撤下后暂停公开引用。专题可编排课程、直播、学习营，集训专题默认安排在赛事前六周发布。',
            'Cards need author attribution and current expert review. Edits clear approval; expired or withdrawn sources stop public citations. Preseason topics default to six weeks before the event.',
          ])}
        />
        <Tabs
          items={[
            {
              key: 'cards',
              label: pick(['知识卡', 'Cards']),
              children: (
                <Space direction="vertical" style={{ width: '100%' }}>
                  {can(permission) && (
                    <Space wrap>
                      <Input
                        aria-label={pick(['新卡片网址标识', 'New card slug'])}
                        placeholder={pick(['新卡片网址标识', 'New card slug'])}
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                      />
                      <Input
                        aria-label={pick(['精选回答编号', 'Selected answer IDs'])}
                        placeholder={pick([
                          '精选回答编号，逗号分隔',
                          'Selected answer IDs, comma separated',
                        ])}
                        value={sources}
                        onChange={(e) => setSources(e.target.value)}
                      />
                      <Button
                        disabled={!slug || !sources}
                        loading={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const body = {
                              slug,
                              sourcePostIds: sources.split(/[，,\s]+/).filter(Boolean),
                            };
                            await request('post', 'cards/draft', {
                              body,
                              idempotencyKey: retry(body),
                            });
                            setRevision((v) => v + 1);
                            message.success(pick(['已生成待编辑草稿', 'Draft ready for editing']));
                          } catch (e) {
                            message.error((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {pick(['从回答生成草稿', 'Draft from answers'])}
                      </Button>
                    </Space>
                  )}
                  <ResourceTable
                    key={revision}
                    resource={{
                      list: 'cards',
                      detail: 'cards/{id}',
                      write: permission,
                      idempotent: true,
                      columns: [
                        'title',
                        'status',
                        'reviewerUserId',
                        'lastCheckedAt',
                        'nextReviewAt',
                      ],
                      filters: ['q', 'status'],
                      labels: {
                        authorPersonIds: ['作者档案', 'Authors'],
                        reviewerUserId: ['核对专家', 'Reviewing expert'],
                        sourcePostIds: ['精选回答编号', 'Selected answer IDs'],
                        nextReviewAt: ['下次复核时间', 'Review due'],
                        aiProvider: ['草稿来源', 'Draft provider'],
                      },
                      actions: [
                        {
                          title: ['分派专家核对', 'Assign expert'],
                          route: 'cards/{id}/assign',
                          method: 'post',
                          permission,
                          idempotent: true,
                          fields: ['reviewerUserId'],
                        },
                        {
                          title: ['发布', 'Publish'],
                          route: 'cards/{id}/publish',
                          method: 'post',
                          permission,
                          idempotent: true,
                          fields: [],
                          allowed: (r) => r.status !== 'PUBLISHED' && !!r.lastCheckedAt,
                        },
                        {
                          title: ['撤下', 'Unpublish'],
                          route: 'cards/{id}/unpublish',
                          method: 'post',
                          permission,
                          idempotent: true,
                          fields: [],
                          allowed: (r) => r.status === 'PUBLISHED',
                        },
                      ],
                    }}
                  />
                </Space>
              ),
            },
            {
              key: 'topics',
              label: pick(['专题与赛前集训', 'Topics and preseason']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'topics',
                    detail: 'topics/{id}',
                    write: permission,
                    idempotent: true,
                    columns: ['title', 'kind', 'eventId', 'publishAt', 'status'],
                    filters: ['q', 'status', 'category'],
                    labels: {
                      publishAt: ['开始展示时间', 'Visible from'],
                      kind: ['专题类型', 'Topic kind'],
                      items: ['编排内容', 'Curated items'],
                      eventId: ['关联赛事', 'Event'],
                    },
                    actions: [
                      {
                        title: ['发布 / 定时发布', 'Publish / Schedule'],
                        route: 'topics/{id}/publish',
                        method: 'post',
                        permission,
                        idempotent: true,
                        fields: [],
                        allowed: (r) => r.status !== 'PUBLISHED',
                      },
                      {
                        title: ['撤下', 'Unpublish'],
                        route: 'topics/{id}/unpublish',
                        method: 'post',
                        permission,
                        idempotent: true,
                        fields: [],
                        allowed: (r) => r.status === 'PUBLISHED',
                      },
                    ],
                  }}
                />
              ),
            },
          ]}
        />
      </Space>
    </PageContainer>
  );
}
