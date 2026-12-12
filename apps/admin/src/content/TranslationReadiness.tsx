import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Collapse,
  Descriptions,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { Link } from 'react-router';
import { useAuth } from '../auth';
import { call, client } from '../api';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { useContentLocales } from './content';
import {
  changedSourceFields,
  translatedText,
  translationFields,
  translationReadiness,
  type TranslationKind,
} from './translation-readiness';

interface Props {
  kind: TranslationKind;
  record: Record<string, unknown>;
  language?: string;
  draft?: Record<string, unknown>;
  dirty?: boolean;
  onSelectLanguage?: (locale: string) => void;
  onRefresh?: () => Promise<unknown>;
  publication?: boolean;
}

/** Readiness is advisory; only existing server publication and translation permissions authorize writes. */
export function TranslationReadiness({
  kind,
  record,
  language,
  draft,
  dirty,
  onSelectLanguage,
  onRefresh,
  publication,
}: Props) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp();
  const { locales, defaultLocale } = useContentLocales();
  const errors = useApiErrorHandler();
  const [busy, setBusy] = useState(false);
  const fields = translationFields[kind];
  const checks = translationReadiness(record, fields, locales);
  const active = checks.find((item) => item.code === language);
  const changes = changedSourceFields(record, draft, fields, defaultLocale);
  const issueCount = checks.filter(
    (item) => item.missing.length || item.outdated.length || item.machine.length,
  ).length;
  const names = (items: typeof fields) => items.map((item) => pick(item.label)).join('、');
  const id = String(record.id ?? record.key ?? '');
  const review = (reviewed: boolean) =>
    modal.confirm({
      title: pick(
        reviewed
          ? ['确认本语言已人工审校？', 'Confirm this language has been reviewed?']
          : ['移除本语言的审校保护？', 'Remove review protection for this language?'],
      ),
      content: pick([
        '此操作不改正文，也不清除源文过期标记。常规机译会保留已审校内容；有权限的强制覆盖仍可替换它。',
        'This changes neither text nor outdated flags. Normal translation preserves reviewed text; an authorized forced overwrite can still replace it.',
      ]),
      onOk: async () => {
        setBusy(true);
        try {
          await call(() =>
            client.POST('/api/admin/v1/translations/review', {
              body: { entityType: kind, entityId: id, locale: language!, reviewed },
            }),
          );
          await onRefresh?.();
          message.success(pick(['审校状态已更新', 'Review status updated']));
        } catch (error) {
          errors(error);
          throw error;
        } finally {
          setBusy(false);
        }
      },
    });
  if (!locales.length)
    return (
      <Alert
        type="info"
        showIcon
        message={pick([
          '语言清单尚未就绪，暂不能完成多语检查。',
          'The language list is not ready; language checks are unavailable.',
        ])}
      />
    );
  return (
    <Card
      size="small"
      title={pick(
        publication
          ? ['发布前多语检查', 'Language check before publishing']
          : ['多语校对', 'Language review'],
      )}
    >
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type={issueCount ? 'warning' : 'success'}
          message={pick(
            issueCount
              ? [
                  `${issueCount} 种语言有缺项、过期或待审内容`,
                  `${issueCount} languages have missing, outdated or unreviewed text`,
                ]
              : [
                  '已保存的关键图文未发现多语缺项',
                  'No language gaps found in the saved key content',
                ],
          )}
          description={pick([
            '按已保存稿检查。发布沿用当前公开及语言回退规则，不会单独发布某种语言。',
            'Checks use saved content. Publication follows the current visibility and language fallback rules; it does not publish individual languages separately.',
          ])}
        />
        {(dirty || changes.length > 0) && (
          <Alert
            type="info"
            showIcon
            message={pick([
              '有未保存修改，请保存后重新核对',
              'Save pending edits and review again',
            ])}
            description={
              changes.length
                ? pick([
                    `原文变化：${names(changes)}。保存后需要重新核对相应译文。`,
                    `Source changed: ${names(changes)}. Review the affected translations after saving.`,
                  ])
                : undefined
            }
          />
        )}
        <Table
          size="small"
          rowKey="code"
          pagination={false}
          dataSource={checks}
          columns={[
            {
              title: pick(['语言', 'Language']),
              render: (_, item) =>
                onSelectLanguage ? (
                  <Button size="small" type="link" onClick={() => onSelectLanguage(item.code)}>
                    {item.name}
                  </Button>
                ) : (
                  item.name
                ),
            },
            {
              title: pick(['检查结果', 'Checks']),
              render: (_, item) => (
                <Space wrap size={4}>
                  {!!item.missing.length && (
                    <Tag>
                      {pick(['缺项', 'Missing'])}: {names(item.missing)}
                    </Tag>
                  )}
                  {!!item.outdated.length && (
                    <Tag color="red">
                      {pick(['源文已变更', 'Source changed'])}: {names(item.outdated)}
                    </Tag>
                  )}
                  {!!item.machine.length && (
                    <Tag color="orange">
                      {pick(['待人工审校', 'Review needed'])}: {names(item.machine)}
                    </Tag>
                  )}
                  {!!item.protectedFields.length && (
                    <Tag color="green">
                      {pick(['人工保护', 'Review protected'])}: {names(item.protectedFields)}
                    </Tag>
                  )}
                  {!item.missing.length &&
                    !item.outdated.length &&
                    !item.machine.length &&
                    !item.protectedFields.length && (
                      <span>{pick(['原文已填写', 'Source present'])}</span>
                    )}
                </Space>
              ),
            },
          ]}
        />
        {active && !active.isDefault && (
          <>
            <Collapse
              size="small"
              items={[
                {
                  key: 'compare',
                  label: pick(['对照当前原文与译文', 'Compare current source and translation']),
                  children: (
                    <Descriptions
                      size="small"
                      column={1}
                      items={fields.map((field) => ({
                        key: field.key,
                        label: pick(field.label),
                        children: (
                          <>
                            <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>
                              {defaultLocale} ·{' '}
                              {translatedText(record, field.key, defaultLocale) || '—'}
                            </Typography.Paragraph>
                            <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>
                              {language} · {translatedText(record, field.key, language!) || '—'}
                            </Typography.Paragraph>
                          </>
                        ),
                      }))}
                    />
                  ),
                },
              ]}
            />
            <Typography.Text type="secondary">
              {pick([
                '手工保存的译文会受常规机译保护。保护与源文过期分别记录；强制覆盖是另一项明确操作。',
                'Saved manual translations are protected from normal translation. Protection and outdated source flags are separate; forced overwrite is a distinct action.',
              ])}
            </Typography.Text>
            {can('translation:run') && id && onRefresh && (
              <Space wrap>
                <Button
                  disabled={busy || dirty || !!active.missing.length || !!active.outdated.length}
                  onClick={() => review(true)}
                >
                  {pick(['标为已审校并保护', 'Mark reviewed and protect'])}
                </Button>
                <Button
                  disabled={busy || dirty || !active.protectedFields.length}
                  onClick={() => review(false)}
                >
                  {pick(['移除审校保护', 'Remove review protection'])}
                </Button>
              </Space>
            )}
          </>
        )}
        {can('setting:read') && (
          <Link to="/settings/glossary">{pick(['核对术语表', 'Check the glossary'])}</Link>
        )}
        {can('translation:run') && (
          <Link to="/settings/translations">
            {pick(['查看翻译任务与失败原因', 'View translation tasks and failures'])}
          </Link>
        )}
      </Space>
    </Card>
  );
}
