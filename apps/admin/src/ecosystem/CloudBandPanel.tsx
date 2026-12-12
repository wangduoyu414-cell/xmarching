import { Alert, App, Button, Space, Tabs } from 'antd';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { downloadExport } from '../api';
import { useI18n } from '../i18n';
import { ResourceTable } from '../management/Resources';
function DownloadMedia({ id, kind }: { id: string; kind: 'tracks' | 'mixes' }) {
  const { pick } = useI18n(),
    { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadExport(
            `/api/admin/v1/cloud-band-${kind}/${id}/media`,
            {},
            kind === 'mixes' ? 'cloud-band.mp4' : 'cloud-band-source',
          );
        } catch (e) {
          message.error(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {pick(['下载审看', 'Download for review'])}
    </Button>
  );
}
export function CloudBandPanel({ challengeId }: { challengeId: string }) {
  const { pick } = useI18n(),
    cache = useQueryClient();
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '先选用成员分轨，再新建合成。时间偏移单位为毫秒：正数延后、负数剪去开头；音量 1 为原音量。成员撤回或分轨调整会使旧合成失效。成片仅供负责人审看。',
          'Select contributions, then create a mix. Offset is in milliseconds: positive delays, negative trims. Gain 1 preserves volume. Withdrawal or adjustment invalidates old mixes. Output is private to group managers.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'tracks',
            label: pick(['成员分轨', 'Contributions']),
            children: (
              <ResourceTable
                initialFilters={{ challengeId }}
                resource={{
                  list: 'cloud-band-tracks',
                  detail: 'cloud-band-tracks/{id}',
                  write: 'ecosystem_learning:write',
                  idempotent: true,
                  columns: [
                    'displayName',
                    'note',
                    'status',
                    'suggestedOffsetMs',
                    'offsetMs',
                    'gain',
                    'retainUntil',
                  ],
                  filters: [],
                  labels: {
                    suggestedOffsetMs: ['建议偏移（毫秒）', 'Suggested offset (ms)'],
                    offsetMs: ['时间偏移（毫秒）', 'Offset (ms)'],
                    gain: ['音量', 'Gain'],
                    retainUntil: ['保存至', 'Retained until'],
                  },
                }}
                rowChildren={(r) =>
                  r.status !== 'WITHDRAWN' && <DownloadMedia id={String(r.id)} kind="tracks" />
                }
              />
            ),
          },
          {
            key: 'mixes',
            label: pick(['合成作品', 'Mixes']),
            children: (
              <ResourceTable
                initialFilters={{ challengeId }}
                resource={{
                  list: 'cloud-band-mixes',
                  detail: 'cloud-band-mixes/{id}',
                  write: 'ecosystem_learning:write',
                  idempotent: true,
                  columns: [
                    'status',
                    'trackCount',
                    'durationSeconds',
                    'errorCode',
                    'createdAt',
                    'retainUntil',
                  ],
                  filters: [],
                  createPreset: () => ({ challengeId, durationSeconds: 60 }),
                  labels: {
                    trackCount: ['分轨数', 'Tracks'],
                    durationSeconds: ['成片时长（秒）', 'Duration (s)'],
                    errorCode: ['失败原因', 'Failure reason'],
                    retainUntil: ['保存至', 'Retained until'],
                  },
                }}
                extra={
                  <Button
                    onClick={() =>
                      cache.invalidateQueries({ queryKey: ['desk', 'cloud-band-mixes'] })
                    }
                  >
                    {pick(['刷新状态', 'Refresh status'])}
                  </Button>
                }
                rowChildren={(r) =>
                  r.status === 'READY' && <DownloadMedia id={String(r.id)} kind="mixes" />
                }
              />
            ),
          },
        ]}
      />
    </Space>
  );
}
