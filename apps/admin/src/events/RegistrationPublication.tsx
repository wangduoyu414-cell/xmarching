import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Input, Select, Space } from 'antd';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { request } from '../management/model';

export function RegistrationPublication({
  entry,
}: {
  entry: {
    id: string;
    teamName: string;
    publicationTeamName?: string;
    status: string;
    updatedAt?: string;
    publication?: Record<string, unknown> | null;
  };
}) {
  const { pick } = useI18n();
  const error = useApiErrorHandler();
  const cache = useQueryClient();
  const [mode, setMode] = useState('NONE');
  const [reference, setReference] = useState('');
  const save = useMutation({
    mutationFn: () =>
      request('put', 'registrations/{id}/publication', {
        keys: { id: entry.id },
        body: { mode, reference: reference.trim(), expectedUpdatedAt: entry.updatedAt },
      }),
    onSuccess: async () => {
      setReference('');
      await Promise.all(
        ['registration', 'registrations', 'desk'].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
    onError: async (e) => {
      error(e);
      await cache.invalidateQueries({ queryKey: ['registration'] });
    },
  });
  return (
    <section style={{ marginTop: 24 }}>
      <h3>{pick(['公开许可', 'Publication permission'])}</h3>
      <p>
        {pick(['当前许可', 'Current permission'])}：
        {entry.publication?.mode === 'NAME'
          ? pick(['仅队名与成绩', 'Team name and results only'])
          : entry.publication
            ? pick(['不公开', 'Not public'])
            : pick(['沿用既有档案状态，待核对许可', 'Existing profile status; verify permission'])}
      </p>
      {typeof entry.publication?.reference === 'string' && <p>{entry.publication.reference}</p>}
      <Space direction="vertical" style={{ width: '100%' }}>
        <Select
          aria-label={pick(['公开范围', 'Publication scope'])}
          value={mode}
          onChange={setMode}
          options={[
            {
              value: 'NONE',
              label: pick(['不公开 / 撤回成绩公开', 'Do not publish / withdraw results']),
            },
            {
              value: 'NAME',
              disabled: !['AWAITING_PAYMENT', 'CONFIRMED'].includes(entry.status),
              label: pick(['只公开队名与成绩', 'Team name and results only']),
            },
          ]}
        />
        <Alert
          type="info"
          message={
            mode === 'NAME'
              ? pick([
                  `公开预览：${entry.publicationTeamName ?? entry.teamName}及已发布成绩。报名队照、简介和私人联系人不公开。已有档案不受此操作修改。`,
                  `Preview: ${entry.publicationTeamName ?? entry.teamName} and published results. Registration photos, introductions and private contacts are excluded. Existing profiles are unchanged.`,
                ])
              : pick([
                  '该报名关联的本场成绩不进入公榜，原始报名和成绩仍可内部处理。',
                  'Results linked to this registration are excluded from the public board. Internal records remain available.',
                ])
          }
        />
        <Input.TextArea
          value={reference}
          maxLength={500}
          onChange={(e) => setReference(e.target.value)}
          aria-label={pick(['许可或撤回依据', 'Permission or withdrawal reference'])}
          placeholder={pick([
            '填写许可来源、批准人或撤回依据（仅后台可见）',
            'Source, approver or withdrawal reference (administrators only)',
          ])}
        />
        <Button
          loading={save.isPending}
          disabled={!entry.updatedAt || reference.trim().length < 2}
          onClick={() => save.mutate()}
        >
          {pick(['保存公开决定', 'Save publication decision'])}
        </Button>
      </Space>
    </section>
  );
}
