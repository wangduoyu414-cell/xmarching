import { ResumeSourceDto } from './resume.dto';
import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ImageDto } from '../auth/user-response.dto';
import { I18nInfoDto } from '../content/shared.dto';
import { TeamRefDto, WorkDetailDto, WorkEventDto, WorkSeasonDto } from '../review/review.dto';
import { CreditDto, ResumeItemDto, ShowMusicDto, TeamMemberDto } from './graph.dto';
import { PlanListQueryDto } from './shared.dto';

export class GraphReadQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) declare lang?: string;
}
export class MemberTeamDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
}
export class MyTeamMemberDto extends TeamMemberDto {
  @ApiProperty({ type: MemberTeamDto, nullable: true }) team!: MemberTeamDto | null;
}
export class OrganizationPublicDto extends I18nInfoDto {
  @ApiProperty({ enum: ['NONE', 'ACTIVE', 'GRACE', 'EXPIRED'] }) membershipStatus!: string;
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty({ type: [String] }) categories!: string[];
  @ApiProperty() regionCode!: string;
  @ApiProperty() city!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) logo!: ImageDto | null;
  @ApiProperty() intro!: string;
  @ApiPropertyOptional() website?: string;
  @ApiProperty({ enum: ['UNCLAIMED', 'CLAIMED'] }) claimStatus!: 'UNCLAIMED' | 'CLAIMED';
  @ApiProperty() foundingPartner!: boolean;
}
export class PersonPublicCardDto extends I18nInfoDto {
  @ApiProperty({ description: '人物已关联账号；不返回账号 id 或身份信息' }) claimed!: boolean;
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty() bio!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) avatar!: ImageDto | null;
  @ApiPropertyOptional() country?: string;
  @ApiPropertyOptional() city?: string;
}
export class PublicResumeItemDto extends ResumeItemDto {
  @ApiPropertyOptional({ type: () => ResumeSourceDto }) source?: ResumeSourceDto;
  @ApiProperty() slug!: string;
  @ApiPropertyOptional() role?: string;
  @ApiPropertyOptional({ type: 'integer' }) toYear?: number;
}
export class PersonPublicDto extends PersonPublicCardDto {
  @ApiProperty({ type: [PublicResumeItemDto] }) items!: PublicResumeItemDto[];
}
export class PersonPublicResumeDto {
  @ApiProperty({ type: PersonPublicCardDto }) person!: PersonPublicCardDto;
  @ApiProperty({ type: [PublicResumeItemDto] }) items!: PublicResumeItemDto[];
}
export class CreditSubjectDto extends MemberTeamDto {
  @ApiProperty({ enum: ['PERSON', 'ORG'] }) type!: 'PERSON' | 'ORG';
}
export class CreditPublicDto extends PickType(CreditDto, [
  'id',
  'showId',
  'subjectType',
  'subjectId',
  'nameText',
  'role',
  'roleNote',
  'sectionCode',
  'status',
] as const) {
  @ApiProperty({ type: CreditSubjectDto }) subject!: CreditSubjectDto;
}
export class ShowPublicCardDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() teamId!: string;
  @ApiProperty() seasonId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() theme!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiPropertyOptional() bpm?: number;
  @ApiProperty() source!: string;
  @ApiProperty({ type: TeamRefDto }) team!: TeamRefDto;
  @ApiProperty({ type: WorkSeasonDto }) season!: WorkSeasonDto;
}
export class ShowResultPublicDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: WorkEventDto }) event!: WorkEventDto;
  @ApiProperty() division!: string;
  @ApiProperty({ type: 'integer' }) place!: number;
  @ApiProperty() totalScore!: number;
  @ApiProperty({ type: String, nullable: true }) award!: string | null;
  @ApiProperty() awardLabel!: string;
}
export class ShowPublicDto extends ShowPublicCardDto {
  @ApiProperty({ type: [CreditPublicDto] }) credits!: CreditPublicDto[];
  @ApiProperty({ type: [ShowMusicDto] }) music!: ShowMusicDto[];
  @ApiProperty({ type: [WorkDetailDto] }) works!: WorkDetailDto[];
  @ApiProperty({ type: [ShowResultPublicDto] }) results!: ShowResultPublicDto[];
}
