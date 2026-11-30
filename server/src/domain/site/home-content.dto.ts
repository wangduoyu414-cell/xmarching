import { ApiProperty } from '@nestjs/swagger';
import { ImageDto } from '../auth/user-response.dto';
import { TopAnswerDto } from '../ecosystem/community-feed.dto';
export class HomeNextEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date-time' }) startAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) registrationClosesAt!:
    string | null;
  @ApiProperty() href!: string;
}
export class HomeRecommendedLessonDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() courseSlug!: string;
  @ApiProperty() courseTitle!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty({ type: Number, nullable: true }) durationSec!: number | null;
  @ApiProperty() learnHref!: string;
}
export class HomeQuestionDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() excerpt!: string;
  @ApiProperty({ type: 'integer' }) usefulCount!: number;
  @ApiProperty({ type: 'integer' }) answerCount!: number;
  @ApiProperty({ type: TopAnswerDto, nullable: true }) topAnswer!: TopAnswerDto | null;
  @ApiProperty() webHref!: string;
  @ApiProperty() learnHref!: string;
}
export class HomeContentDoorsDto {
  @ApiProperty({ type: HomeNextEventDto, nullable: true }) nextEvent!: HomeNextEventDto | null;
  @ApiProperty({ type: HomeRecommendedLessonDto, nullable: true })
  recommendedLesson!: HomeRecommendedLessonDto | null;
  @ApiProperty({ type: [HomeQuestionDto] }) hotQuestions!: HomeQuestionDto[];
}
