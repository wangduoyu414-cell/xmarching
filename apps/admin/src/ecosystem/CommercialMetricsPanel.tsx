import { Alert, Button, Card, Empty, Form, InputNumber, Space, Table, Typography } from 'antd';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { components } from '@xmarching/api-types';
import { request } from '../management/model';
export function CommercialMetricsPanel() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [selected, setSelected] = useState<number>();
  const report = useQuery({
    queryKey: ['commercial-retention', selected],
    enabled: !!selected,
    queryFn: () =>
      request<components['schemas']['CommercialRetentionDto']>(
        'get',
        'community/commercial/retention',
        { query: { year: selected } },
      ),
  });
  return (
    <Card title="商业内容与留存">
      <Form layout="inline" onFinish={() => setSelected(year)}>
        <Form.Item label="赛季">
          <InputNumber min={2000} max={2200} value={year} onChange={(v) => v && setYear(v)} />
        </Form.Item>
        <Form.Item>
          <Button htmlType="submit" loading={report.isFetching}>
            查看对比
          </Button>
        </Form.Item>
      </Form>
      {report.isError ? (
        <Alert
          type="error"
          showIcon
          message="商业内容统计读取失败"
          description={(report.error as Error).message}
          action={<Button onClick={() => void report.refetch()}>重试</Button>}
        />
      ) : !selected ? (
        <Empty description="选择赛季，查看商业内容展示和同期群留存" />
      ) : (
        <Table
          loading={report.isFetching}
          rowKey={(r) => `${r.cohortWeek}-${r.exposed}-${r.day}`}
          dataSource={report.data?.rows ?? []}
          pagination={false}
          scroll={{ x: true }}
          locale={{ emptyText: '暂无已完整经过 7/30 天观察期的账号' }}
          columns={[
            { title: '首访周（北京）', dataIndex: 'cohortWeek' },
            {
              title: '首日商业卡',
              dataIndex: 'exposed',
              render: (v: boolean) => (v ? '看过' : '没看过'),
            },
            { title: '观察日', dataIndex: 'day', align: 'right' },
            { title: '成熟样本', dataIndex: 'users', align: 'right' },
            { title: '回访人数', dataIndex: 'returned', align: 'right' },
            { title: '留存率', dataIndex: 'rate', align: 'right', render: (v: number) => `${v}%` },
          ]}
        />
      )}
      {report.data && (
        <>
          <Space wrap>
            <Typography.Text>下发 {report.data.offered}</Typography.Text>
            <Typography.Text>展示 {report.data.shown}</Typography.Text>
            <Typography.Text>不感兴趣 {report.data.hidden}</Typography.Text>
            <Typography.Text>有用 {report.data.useful}</Typography.Text>
          </Space>
          <Typography.Paragraph type="secondary">{report.data.methodology}</Typography.Paragraph>
        </>
      )}
    </Card>
  );
}
