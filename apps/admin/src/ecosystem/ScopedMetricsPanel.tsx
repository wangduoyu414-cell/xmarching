import { Alert, Button, Card, Col, InputNumber, Row, Select, Space, Statistic } from 'antd';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { components } from '@xmarching/api-types';
import { ReferenceSelect } from '../management/Fields';
import { request } from '../management/model';
import { useI18n } from '../i18n';
export function ScopedMetricsPanel() {
  const { pick } = useI18n();
  const [type, setType] = useState('TEAM'),
    [id, setId] = useState(''),
    [year, setYear] = useState(new Date().getFullYear()),
    [selected, setSelected] = useState<{ type: string; id: string; year: number }>();
  const report = useQuery({
    queryKey: ['scoped-metrics', selected],
    enabled: !!selected,
    queryFn: () =>
      request<components['schemas']['ScopedMetricReportDto']>(
        'get',
        'metrics/scopes/{scopeType}/{id}',
        { keys: { scopeType: selected!.type, id: selected!.id }, query: { year: selected!.year } },
      ),
  });
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '按当前权限与现存业务记录即时汇总。学校汇总本校乐团；历史隐私、删除和归属更正会影响重算。',
          'Live aggregation of retained records within the current scope. Privacy, deletion and affiliation corrections affect recalculation.',
        ])}
      />
      <Space wrap>
        <Select
          aria-label={pick(['统计范围', 'Scope'])}
          value={type}
          onChange={(v) => {
            setType(v);
            setId('');
          }}
          options={[
            { value: 'TEAM', label: pick(['乐团', 'Team']) },
            { value: 'SCHOOL', label: pick(['学校', 'School']) },
            { value: 'ORG', label: pick(['机构', 'Organization']) },
          ]}
        />
        <ReferenceSelect
          labelText={pick(['选择对象', 'Select organization or team'])}
          resource={type === 'TEAM' ? 'teams' : type === 'SCHOOL' ? 'schools' : 'orgs'}
          value={id}
          onChange={(v) => setId(String(v ?? ''))}
        />
        <InputNumber
          aria-label={pick(['赛季', 'Season'])}
          min={2000}
          max={2200}
          value={year}
          onChange={(v) => v && setYear(v)}
        />
        <Button
          type="primary"
          disabled={!id}
          loading={report.isFetching}
          onClick={() => setSelected({ type, id, year })}
        >
          {pick(['查询', 'Query'])}
        </Button>
      </Space>
      {report.isError && <Alert type="error" message={(report.error as Error).message} />}
      {report.data && (
        <Row gutter={[16, 16]}>
          {report.data.metrics.map((m) => (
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
    </Space>
  );
}
