import { Alert, App, Button, Space } from 'antd';
import { useState } from 'react';
import { downloadExport } from '../api';
import { useI18n } from '../i18n';
import { ResourceTable } from '../management/Resources';

function ExportReport({ id }: { id: string }) {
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
            `/api/admin/v1/teaching-reports/${id}/export`,
            {},
            'teaching-report.xlsx',
          );
        } catch (error) {
          message.error(error instanceof Error ? error.message : String(error));
        } finally {
          setBusy(false);
        }
      }}
    >
      {pick(['导出汇报 Excel', 'Export report to Excel'])}
    </Button>
  );
}
export function TeachingReportsPanel() {
  const { pick } = useI18n();
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '选择乐团和北京日期生成汇报，再编辑总结、教学成果与后续计划。系统统计保留生成时快照；不包含学生名单，未统计的比例不推算。',
          'Generate a report for a team and Beijing date range, then edit its narrative. Statistics remain a snapshot; no student roster or inferred attendance rates are included.',
        ])}
      />
      <ResourceTable
        resource={{
          list: 'teaching-reports',
          detail: 'teaching-reports/{id}',
          write: 'ecosystem_learning:write',
          idempotent: true,
          columns: ['title', 'teamName', 'fromDate', 'toDate', 'generatedAt'],
          filters: ['teamId'],
          labels: {
            fromDate: ['开始日期', 'Start date'],
            toDate: ['结束日期', 'End date'],
            summary: ['教学总结', 'Summary'],
            achievements: ['教学成果', 'Achievements'],
            nextSteps: ['后续计划', 'Next steps'],
            methodology: ['统计口径', 'Methodology'],
            metrics: ['统计快照', 'Statistics snapshot'],
          },
        }}
        rowChildren={(row) => <ExportReport id={String(row.id)} />}
      />
    </Space>
  );
}
