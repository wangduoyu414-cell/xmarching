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
            '新 POSE 记录来自跟练镜。完成度按摄像头与示范同时播放的秒数除以示范时长计算，不采集图像或评判姿态。旧记录保留原值。结果由学员设备计算，仅作练习反馈，达到打卡规则才计入出勤。',
            'New POSE entries show follow-along time with both camera and demo playing as a percentage of demo duration. No images are collected or posture graded. Older entries keep their original values. Attendance follows the completion threshold.',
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
              score: ['分数 / 跟练完成度', 'Score / Follow-along'],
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
