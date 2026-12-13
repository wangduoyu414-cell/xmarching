import { SponsorDto } from '../ecosystem/sponsors.dto';
import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { ImageDto } from '../auth/user-response.dto';
import { CatalogInputDto, CatalogQueryDto } from '../content/catalog.dto';
import {
  AdminContentDto,
  ContentFileRefDto,
  I18nInfoDto,
  PublicContentQueryDto,
} from '../content/shared.dto';
import { VIDEO_STATES, VideoInfoDto } from '../review/review.dto';
import { LearnCourseConfigDto } from '../ecosystem/course-config.dto';
import { LessonLearningInputDto } from './curriculum.dto';

export const COURSE_LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
/** LOGIN 登录即可观看；MEMBER 需要有效的联盟会员 */
export const COURSE_ACCESS = ['LOGIN', 'MEMBER'] as const;
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const CODE = /^[A-Z][A-Z0-9_]{0,29}$/;

export class CourseInputDto extends CatalogInputDto {
  @ApiProperty() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @Length(3, 80) slug!: string;
  @ApiProperty({ description: '课程方向：专业方向字典中标记为课程方向的代码，例如 COLOR_GUARD' })
  @Matches(CODE)
  track!: string;
  @ApiProperty({ enum: COURSE_LEVELS }) @IsIn(COURSE_LEVELS) level!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  summary?: Record<string, string> | null;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  description?: Record<string, string> | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(ULID)
  coverFileId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: '主讲老师（名人堂人物）' })
  @IsOptional()
  @Matches(ULID)
  teacherId?: string | null;
  @ApiPropertyOptional({ enum: COURSE_ACCESS, default: 'LOGIN' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(COURSE_ACCESS)
  access?: string;
}
export class CoursePatchDto extends PartialType(CourseInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
export class AdminCourseDto extends AdminContentDto {
  @ApiPropertyOptional({
    type: LearnCourseConfigDto,
    description: '已启用学堂配置时返回，access 为实际访问方式。',
  })
  learning?: LearnCourseConfigDto;
  @ApiProperty() slug!: string;
  @ApiProperty() track!: string;
  @ApiProperty({ enum: COURSE_LEVELS }) level!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  summary!: Record<string, string> | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  description!: Record<string, string> | null;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) coverFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: String, nullable: true }) teacherId!: string | null;
  @ApiProperty({ enum: COURSE_ACCESS }) access!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'OFFLINE'] }) status!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
}
export class AdminCourseQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional() @IsOptional() @Matches(CODE) track?: string;
  @ApiPropertyOptional({ enum: COURSE_LEVELS }) @IsOptional() @IsIn(COURSE_LEVELS) level?: string;
  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLISHED', 'OFFLINE'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED', 'OFFLINE'])
  status?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(ULID) teacherId?: string;
}
export class LessonInputDto extends CatalogInputDto {
  @ApiProperty() @Matches(ULID) courseId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(ULID)
  coverFileId?: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  @IsOptional()
  @IsObject()
  summary?: Record<string, string> | null;
  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: '试看：登录用户无需满足课程权限即可观看这一节',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  freePreview?: boolean;
}
export class LessonPatchDto extends PartialType(LessonInputDto, { skipNullProperties: false }) {
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
class LessonTeachingDto extends OmitType(LessonLearningInputDto, ['summary', 'version'] as const) {}
export class WorkshopLessonInputDto extends IntersectionType(LessonInputDto, LessonTeachingDto) {}
export class WorkshopLessonPatchDto extends IntersectionType(LessonPatchDto, LessonTeachingDto) {}
export class LessonVideoPreviewDto {
  @ApiProperty({ type: String, nullable: true }) url!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) expiresAt!: Date | null;
  @ApiProperty({ enum: ['SIGNED', 'PRIVATE'] }) mode!: string;
}
export class AdminLessonDto extends AdminContentDto {
  @ApiProperty({ description: '当前视频或已发布时间轴可用，未计入用户权限' }) ready!: boolean;
  @ApiProperty({ type: ContentFileRefDto, nullable: true }) coverFileId!: ContentFileRefDto | null;
  @ApiProperty({ type: [String] }) tips!: string[];
  @ApiProperty({ type: [String] }) mistakes!: string[];
  @ApiProperty({ enum: ['VIDEO', 'AVATAR_3D', 'DRILL_3D', 'LIVE_REPLAY', 'QUIZ'] }) kind!: string;
  @ApiProperty({ type: String, nullable: true }) stageId!: string | null;
  @ApiProperty({ type: String, nullable: true }) timelineId!: string | null;
  @ApiProperty({ type: 'integer', nullable: true }) durationSec!: number | null;

  @ApiProperty() courseId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) title!: Record<
    string,
    string
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, nullable: true })
  summary!: Record<string, string> | null;
  @ApiProperty({ type: VideoInfoDto, nullable: true }) video!: VideoInfoDto | null;
  @ApiProperty() freePreview!: boolean;
}
export class AdminLessonQueryDto extends CatalogQueryDto {
  @ApiProperty() @Matches(ULID) courseId!: string;
  @ApiPropertyOptional({ enum: VIDEO_STATES })
  @IsOptional()
  @IsIn(VIDEO_STATES)
  videoStatus?: string;
}

/* ---------- public ---------- */
export class CourseQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional() @IsOptional() @Matches(CODE) track?: string;
  @ApiPropertyOptional({ enum: COURSE_LEVELS }) @IsOptional() @IsIn(COURSE_LEVELS) level?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(ULID) teacherId?: string;
}
export class CourseTeacherDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) photo!: ImageDto | null;
}
export class CourseTrackDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class CourseCardDto extends I18nInfoDto {
  @ApiPropertyOptional({
    description: '仅课程目录返回。当前课程的封面、简介、级别、视频与已发布的 3D 示意均达标。',
  })
  catalogReady?: boolean;
  @ApiPropertyOptional({ type: SponsorDto, nullable: true }) sponsor?: SponsorDto | null;
  @ApiPropertyOptional({
    type: LearnCourseConfigDto,
    description: '已启用学堂配置时返回，access 为实际访问方式。',
  })
  learning?: LearnCourseConfigDto;
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ type: CourseTrackDto }) track!: CourseTrackDto;
  @ApiProperty({ enum: COURSE_LEVELS }) level!: string;
  @ApiProperty() title!: string;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty({ type: CourseTeacherDto, nullable: true }) teacher!: CourseTeacherDto | null;
  @ApiProperty({ enum: COURSE_ACCESS }) access!: string;
  @ApiProperty({ type: 'integer' }) lessonCount!: number;
  @ApiProperty({ type: 'integer', description: '已就绪课时的总时长（秒）' }) durationSec!: number;
}
export class CourseCatalogDto {
  @ApiProperty({ type: [CourseTrackDto], description: '课程表的行（课程方向）' })
  tracks!: CourseTrackDto[];
  @ApiProperty({ enum: COURSE_LEVELS, isArray: true, description: '课程表的列（级别）' })
  levels!: string[];
  @ApiProperty({ type: [CourseCardDto] }) courses!: CourseCardDto[];
}
export class LessonItemDto {
  @ApiPropertyOptional({ enum: ['VIDEO', 'AVATAR_3D', 'DRILL_3D', 'LIVE_REPLAY', 'QUIZ'] })
  kind?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) stageId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) timelineId?: string | null;
  @ApiPropertyOptional() accessAllowed?: boolean;

  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: 'integer', nullable: true }) durationSec!: number | null;
  @ApiProperty() freePreview!: boolean;
  @ApiProperty({ description: '视频已转码可播放' }) ready!: boolean;
  @ApiProperty({ type: 'integer', nullable: true, description: '我的观看位置（秒）' })
  positionSec!: number | null;
  @ApiProperty() completed!: boolean;
}
export class CourseDetailDto extends CourseCardDto {
  @ApiProperty() description!: string;
  @ApiProperty({ type: [LessonItemDto] }) lessons!: LessonItemDto[];
  @ApiProperty({
    enum: [
      'OK',
      'LOGIN_REQUIRED',
      'MEMBERSHIP_REQUIRED',
      'ENTITLEMENT_REQUIRED',
      'FEATURE_DISABLED',
      'STAGE_LOCKED',
    ],
    description: '当前访问者能否观看非试看课时',
  })
  accessState!: string;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
export class LessonPlayDto {
  @ApiPropertyOptional({ type: ImageDto, nullable: true, description: '视频课时封面' })
  cover?: ImageDto | null;
  @ApiPropertyOptional({ description: '登录后记录学习进度；匿名免费课不记录' })
  progressTracked?: boolean;
  @ApiProperty({
    enum: ['HLS', 'ALIYUN_PLAYAUTH', 'TIMELINE'],
    description: 'HLS 直接播放签名地址；ALIYUN_PLAYAUTH 使用阿里云播放器解密私有加密视频',
  })
  mode!: string;
  @ApiProperty({ type: String, nullable: true }) hlsUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) videoId!: string | null;
  @ApiProperty({ type: String, nullable: true }) playAuth!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
  @ApiProperty({ description: '本次播放令牌；同一账号在别处开始播放后失效' }) playToken!: string;
  @ApiProperty({ description: '动态水印文字：昵称与手机号/邮箱的部分字符' }) watermark!: string;
  @ApiProperty({ type: 'integer' }) resumeAt!: number;
}
export class LessonProgressInputDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    description: '本次练习使用的已发布时间轴版本',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  timelineVersion?: number;
  @ApiPropertyOptional({
    type: 'array',
    maxItems: 200,
    items: { type: 'integer', minimum: -1, maximum: 199 },
    description: '已发布单选题按时间轴次序填写选项下标，未答为 -1。随堂自测不作为考试成绩。',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(-1, { each: true })
  @Max(199, { each: true })
  quizAnswers?: number[];
  @ApiProperty() @IsString() @Length(26, 26) playToken!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @Transform(({ value }) => (typeof value === 'number' ? Math.floor(value) : value))
  @IsInt()
  @Min(0)
  @Max(86400)
  positionSec!: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'number' ? Math.round(value) : value))
  @IsInt()
  @Min(1)
  @Max(86400)
  durationSec?: number;
}
export class LessonProgressDto {
  @ApiProperty({ type: 'integer' }) positionSec!: number;
  @ApiProperty() completed!: boolean;
}
export class MyCourseDto {
  @ApiProperty({ type: CourseCardDto }) course!: CourseCardDto;
  @ApiProperty({ type: 'integer' }) completedLessons!: number;
  @ApiProperty({ type: String, nullable: true, description: '上次观看的课时' })
  lastLessonId!: string | null;
  @ApiProperty() lastLessonTitle!: string;
  @ApiProperty({ type: 'integer' }) lastPositionSec!: number;
  @ApiProperty({ type: String, format: 'date-time' }) lastWatchedAt!: Date;
}
