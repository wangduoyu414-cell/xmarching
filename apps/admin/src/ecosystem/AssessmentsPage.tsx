import { PageContainer } from '@ant-design/pro-components';
import { Alert, Space } from 'antd';
import { ResourceTable } from '../management/Resources';
import { useI18n } from '../i18n';
export function AssessmentsPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['跟练与录音测评', 'Practice assessments'])}>
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '结果由学员设备计算，仅作练习反馈，不作为专业测评或认证。完成度达到打卡规则才计入出勤；后台只查看结果，原始录音由本人保管。',
            'Results are calculated on learner devices for practice feedback, not certification. Attendance follows the completion threshold; raw audio is only accessible to its owner.',
          ])}
        />
        <ResourceTable
          resource={{
            list: 'assessments',
            columns: [
              'createdAt',
              'userId',
              'lessonId',
              'kind',
              'score',
              'completion',
              'checkInIds',
              'metrics',
            ],
            filters: ['lessonId', 'kind'],
            labels: {
              userId: ['学员编号', 'Learner ID'],
              lessonId: ['课时编号', 'Lesson ID'],
              kind: ['类型', 'Kind'],
              score: ['分数', 'Score'],
              completion: ['完成度', 'Completion'],
              checkInIds: ['打卡记录', 'Check-ins'],
              metrics: ['数值指标', 'Metrics'],
            },
          }}
        />
      </Space>
    </PageContainer>
  );
}
