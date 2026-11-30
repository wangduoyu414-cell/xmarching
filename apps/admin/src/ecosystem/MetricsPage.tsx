import { CommercialMetricsPanel } from './CommercialMetricsPanel';
import { ScopedMetricsPanel } from './ScopedMetricsPanel';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Form,
  InputNumber,
  Modal,
  Row,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import type { components } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { PERSONA_LABELS, useRetryKey } from './shared';

type Report = components['schemas']['MetricReportDto'];
type Kind = 'north-star' | 'roles' | 'cohorts' | 'retention' | 'governance' | 'operations';
const QUERY = ['ecosystem-metrics'];
const latestDay = () => new Date(Date.now() + 8 * 3600000 - 86400000).toISOString().slice(0, 10);
function ReportContents({ report, kind }: { report: Report; kind: Kind }) {
  if (!report.available) return <Empty description="所选范围尚无已计算的快照" />;
  const values = Object.fromEntries(report.metrics.map((m) => [m.key, m.value]));
  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        快照日期 {report.snapshotDate} · 北京时间 · 计算于{' '}
        {report.computedAt
          ? new Date(report.computedAt).toLocaleString('zh-CN', {
              timeZone: 'Asia/Shanghai',
              hour12: false,
            })
          : '—'}
      </Typography.Text>
      {kind === 'roles' ? (
        <Table
          pagination={false}
          rowKey="key"
          scroll={{ x: 480 }}
          dataSource={Object.entries(PERSONA_LABELS).map(([key, label]) => ({
            key,
            label,
            total: values[`role_${key}_total`],
            active: values[`role_${key}_active_7d`],
            rate: values[`role_${key}_rate`],
          }))}
          columns={[
            { title: '身份', dataIndex: 'label' },
            { title: '账号数', dataIndex: 'total' },
            { title: '近 7 天活跃', dataIndex: 'active' },
            { title: '周活跃率', dataIndex: 'rate', render: (v: number) => `${v}%` },
          ]}
        />
      ) : (
        <Row gutter={[16, 16]}>
          {report.metrics.map((m) => (
            <Col xs={24} sm={12} xl={8} key={m.key}>
              <Card>
                <Statistic
                  title={m.label}
                  value={m.value}
                  precision={m.key.endsWith('_rate') ? 2 : 0}
                />
              </Card>
            </Col>
          ))}
        </Row>
      )}
      {kind === 'north-star' && (
        <Card title="每日快照">
          <Table
            rowKey="date"
            size="small"
            pagination={{ pageSize: 10 }}
            scroll={{ x: 580 }}
            dataSource={[...report.series].reverse().map((s) => ({
              date: s.date,
              ...Object.fromEntries(s.metrics.map((m) => [m.key, m.value])),
            }))}
            columns={[
              { title: '日期（北京）', dataIndex: 'date' },
              { title: '赛季活跃乐团', dataIndex: 'north_star_teams' },
              { title: '本季有档案更新', dataIndex: 'season_updated_teams' },
              { title: '成员近 30 天活跃', dataIndex: 'member_active_teams_30d' },
            ]}
          />
        </Card>
      )}
    </Space>
  );
}
function ComputeDay({ onClose }: { onClose: () => void }) {
  const [date, setDate] = useState(dayjs(latestDay())),
    [busy, setBusy] = useState(false),
    cache = useQueryClient(),
    retry = useRetryKey(),
    error = useApiErrorHandler(),
    { message } = App.useApp();
  const save = async () => {
    const body = { date: date.format('YYYY-MM-DD') };
    setBusy(true);
    try {
      const result = await call(() =>
        client.POST('/api/admin/v1/metrics/recompute', {
          body,
          params: { header: { 'Idempotency-Key': retry(body) } },
        }),
      );
      await cache.invalidateQueries({ queryKey: QUERY });
      message.success(`${result.date} 的 ${result.snapshots} 项指标已计算`);
      onClose();
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title="重算每日快照"
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText="开始计算"
      cancelText="取消"
    >
      <Typography.Paragraph>
        按当前仍保留的业务记录重新计算，覆盖该日原快照并保留操作审计。仅支持已经结束的北京日期。
      </Typography.Paragraph>
      <DatePicker
        aria-label="快照日期"
        value={date}
        allowClear={false}
        onChange={(v) => v && setDate(v)}
        maxDate={dayjs(latestDay())}
        minDate={dayjs('2000-01-01')}
      />
    </Modal>
  );
}
export function MetricsPage() {
  const day = latestDay();
  const [form] = Form.useForm();
  const [kind, setKind] = useState<Kind>('north-star'),
    [filters, setFilters] = useState<{ year?: number; from?: string; to?: string }>({}),
    [computing, setComputing] = useState(false),
    { can } = useAuth();
  const report = useQuery({
    queryKey: [...QUERY, kind, filters],
    queryFn: () =>
      call(() => client.GET(`/api/admin/v1/metrics/${kind}`, { params: { query: filters } })),
  });
  useEffect(() => {
    if (report.data && form.getFieldValue('year') === undefined)
      form.setFieldValue('year', report.data.seasonYear);
  }, [report.data, form]);
  return (
    <PageContainer title="生态数据">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        {report.data && !report.data.featureEnabled && (
          <Alert
            type="info"
            showIcon
            message="行为统计尚未开启"
            description="开启后按北京时间每日 00:15 计算前一天快照。已保存的数据仍可查看。"
          />
        )}
        <Card>
          <Form
            layout="vertical"
            onFinish={(v: { year: number; range?: [dayjs.Dayjs, dayjs.Dayjs] }) =>
              setFilters({
                year: v.year,
                ...(v.range
                  ? { from: v.range[0].format('YYYY-MM-DD'), to: v.range[1].format('YYYY-MM-DD') }
                  : {}),
              })
            }
            form={form}
          >
            <Row gutter={[16, 16]} align="bottom">
              <Col xs={24} sm={6} lg={4}>
                <Form.Item
                  name="year"
                  label="赛季"
                  rules={[{ required: true }]}
                  style={{ marginBottom: 0 }}
                >
                  <InputNumber min={2000} max={2200} precision={0} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={24} sm={18} lg={12}>
                <Form.Item name="range" label="日期范围" style={{ marginBottom: 0 }}>
                  <DatePicker.RangePicker
                    maxDate={dayjs(day)}
                    style={{ width: '100%', minWidth: 0 }}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} lg={8}>
                <Space wrap>
                  <Button htmlType="submit" type="primary" loading={report.isFetching}>
                    查询
                  </Button>
                  {can('ecosystem_operations:write') && (
                    <Button
                      disabled={!report.data?.featureEnabled}
                      onClick={() => setComputing(true)}
                    >
                      重算快照
                    </Button>
                  )}
                </Space>
              </Col>
            </Row>
          </Form>
        </Card>
        <Tabs
          activeKey={kind}
          onChange={(k) => setKind(k as Kind)}
          items={[
            { key: 'north-star', label: '北极星与学习' },
            { key: 'roles', label: '身份周活跃' },
            { key: 'cohorts', label: '赛季同期群' },
            { key: 'retention', label: '乐团续季率' },
            { key: 'governance', label: '社区治理' },
            { key: 'operations', label: '运营时长' },
          ]}
        />
        <Typography.Paragraph type="secondary">
          {kind === 'retention'
            ? '续季率 = 两季均活跃乐团 ÷ 上季活跃乐团；赛季内须同时有档案更新和成员真实行为。当前赛季为累计值，不把赛季中途沉默视为流失。'
            : kind === 'governance'
              ? '举报、裁定、处罚与申诉按当前保存的记录重算；处理时长按案件创建至裁定，不公开个案或身份。'
              : kind === 'operations'
                ? '已关闭待办从创建至关闭计时；未结与逾期包含以前赛季的积压。旧记录关闭时间以迁移时的最后更新时间近似。'
                : kind === 'north-star'
                  ? '活跃乐团须同时满足：本赛季节目、成员、装备、署名或动态有更新，且成员近 30 天有学习、社区或对接行为。仅统计公开乐团。'
                  : kind === 'roles'
                    ? '按当前有效身份统计近 7 天有真实学习、社区或对接行为的账号。同一账号拥有多个身份时，会分别计入相应行。'
                    : '按账号注册赛季分组，观察新账号本季活跃与上季账号本季回访。赛季默认从上年 12 月开始，可在赛季阶段配置中调整。'}
        </Typography.Paragraph>
        {report.isError ? (
          <Alert
            type="error"
            showIcon
            message="指标读取失败"
            description="请检查赛季日历与日期范围（最多 366 个日期），或刷新后重试。"
            action={<Button onClick={() => void report.refetch()}>重试</Button>}
          />
        ) : report.isPending ? (
          <Card loading />
        ) : (
          report.data && <ReportContents report={report.data} kind={kind} />
        )}
        <Tag>数据按日计算，今天的行为将在明天体现</Tag>
      </Space>
      <Card title="乐团 / 学校 / 机构赛季数据" style={{ marginTop: 24 }}>
        <ScopedMetricsPanel />
        <CommercialMetricsPanel />
      </Card>
      {computing && <ComputeDay onClose={() => setComputing(false)} />}
    </PageContainer>
  );
}
