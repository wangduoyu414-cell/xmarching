import { useState } from 'react';
import { App, Input, Select } from 'antd';
import { useI18n } from '../../i18n';
import { payload } from '../Fields';
import { fieldsFor, request } from '../model';
import { FormSheet } from '../Resources';
import { ResultDiff } from './ResultDiff';
import { editableResults, resultSubmission, type ResultWorkspace } from './workspace';

export function ResultEditor({
  id,
  snapshot,
  close,
  saved,
}: {
  id: string;
  snapshot: ResultWorkspace;
  close: () => void;
  saved: () => Promise<void>;
}) {
  const { pick } = useI18n();
  const { modal } = App.useApp();
  const [reason, setReason] = useState('');
  const schema = fieldsFor('events/{id}/results', 'put');
  const correcting = snapshot.official.length > 0;
  const [publication, setPublication] = useState(false);
  return (
    <FormSheet
      title={pick(['成绩与发布状态', 'Results and publication'])}
      schema={schema}
      omit={['published', 'expectedRevision', 'correctionReason']}
      initial={{ items: editableResults(snapshot.working) }}
      close={close}
      submit={async (v) => {
        const submission = resultSubmission(
          snapshot,
          payload(schema, v).items,
          publication,
          reason,
        );
        if (submission.issue === 'items')
          throw new Error(
            pick([
              '请先核对成绩明细，至少保留一条有效成绩',
              'Check the entries and keep at least one valid result',
            ]),
          );
        if (submission.issue === 'reason')
          throw new Error(pick(['请填写公开更正说明', 'Enter a public correction notice']));
        const { body } = submission;
        if (body.published) {
          const ok = await modal.confirm({
            title: pick(['确认整场发布范围', 'Confirm the complete results list']),
            width: 780,
            okText: pick(['确认发布', 'Publish']),
            cancelText: pick(['返回编辑', 'Keep editing']),
            content: (
              <>
                <p>
                  {pick([
                    '官网榜单、节目与团队荣誉将采用此次发布的成绩。首次公布时间和问询期限保持不变。',
                    'The public standings and linked records will reflect these results. The original release date and inquiry window are preserved.',
                  ])}
                </p>
                {correcting && <p style={{ overflowWrap: 'anywhere' }}>{body.correctionReason}</p>}
                <ResultDiff official={snapshot.official} next={body.items} />
              </>
            ),
          });
          if (!ok)
            throw new Error(
              pick(['尚未发布，编辑内容已保留。', 'Not published. Your edits are still here.']),
            );
        }
        await request('put', 'events/{id}/results', {
          keys: { id },
          body,
        });
        await saved();
      }}
    >
      {publication && correcting && (
        <label>
          {pick([
            '公开更正说明（请勿填写私人问询信息）',
            'Public correction notice (exclude private information)',
          ])}
          <Input.TextArea
            maxLength={400}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            showCount
          />
        </label>
      )}
      <label>
        {pick(['整场成绩的发布状态', 'Publication for every result'])}
        <Select
          style={{ width: '100%' }}
          value={String(publication)}
          onChange={(v) => setPublication(v === 'true')}
          options={[
            { value: 'false', label: pick(['全部保存为草稿', 'Save all as draft']) },
            { value: 'true', label: pick(['发布全部成绩', 'Publish all results']) },
          ]}
        />
      </label>
    </FormSheet>
  );
}
