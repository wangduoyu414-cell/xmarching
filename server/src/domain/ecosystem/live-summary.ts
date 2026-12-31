import { ApiProperty } from '@nestjs/swagger';
import { LiveAttendance } from '../../generated/prisma/client';
import { LiveQuizInputDto } from './live.dto';
export class LiveWeakSkillDto {
  @ApiProperty() quizId!: string;
  @ApiProperty({ type: String, nullable: true }) skillCode!: string | null;
  @ApiProperty() title!: string;
  @ApiProperty() answered!: number;
  @ApiProperty() incorrect!: number;
  @ApiProperty({ description: 'Percentage from 0 to 100, rounded to two decimal places.' })
  incorrectRate!: number;
}
export class LiveSummaryDto {
  @ApiProperty() sessionId!: string;
  @ApiProperty() participants!: number;
  @ApiProperty() checkedIn!: number;
  @ApiProperty({ description: 'Percentage from 0 to 100, rounded to two decimal places.' })
  attendanceRate!: number;
  @ApiProperty() completed!: number;
  @ApiProperty({ description: 'Percentage from 0 to 100, rounded to two decimal places.' })
  completionRate!: number;
  @ApiProperty({ type: [LiveWeakSkillDto] }) weakSkills!: LiveWeakSkillDto[];
  @ApiProperty() methodology!: string;
}
export function summarizeLive(
  sessionId: string,
  rows: Pick<LiveAttendance, 'checkedIn' | 'followAlongCompletion' | 'quizResults'>[],
  quizzes: LiveQuizInputDto[],
): LiveSummaryDto {
  const ratio = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 100 : 0);
  const checkedIn = rows.filter((r) => r.checkedIn).length,
    completed = rows.filter((r) => r.followAlongCompletion === 100).length;
  return {
    sessionId,
    participants: rows.length,
    checkedIn,
    attendanceRate: ratio(checkedIn, rows.length),
    completed,
    completionRate: ratio(completed, rows.length),
    weakSkills: quizzes
      .map((q) => {
        const answers = rows.flatMap((r) =>
          (r.quizResults as { id: string; correct: boolean }[]).filter((a) => a.id === q.id),
        );
        const incorrect = answers.filter((a) => !a.correct).length;
        return {
          quizId: q.id,
          skillCode: q.skillCode ?? null,
          title: q.question,
          answered: answers.length,
          incorrect,
          incorrectRate: ratio(incorrect, answers.length),
        };
      })
      .filter((q) => q.incorrect > 0)
      .sort((a, b) => b.incorrectRate - a.incorrectRate),
    methodology:
      '分母为实际入场学员（不含主讲/助教），签到沿用服务端在线时长；跟练自报 100% 计完成，不等同课程或证书完成。薄弱项来自首次小测答题，未答不当作答错，无个人名单。',
  };
}
