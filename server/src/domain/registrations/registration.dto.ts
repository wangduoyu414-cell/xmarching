import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { RegistrationStatus, RegistrationPaymentMethod } from '../../generated/prisma/client';
import { PaginationDto } from '../../common/pagination';
import { PhoneDto } from '../auth/user.dto';
import { ContentCountryDto, MoneyDto } from '../content/shared.dto';
import { CustomerServiceItemDto } from '../content/customer-services.dto';
import { FileViewDto } from '../files/dto';
import { ImageDto } from '../auth/user-response.dto';
import { MemberUserDto, TimelineDto } from '../memberships/dto';
export const REGISTRATION_STATUSES = [
  'SUBMITTED',
  'AWAITING_PAYMENT',
  'CONFIRMED',
  'REJECTED',
  'CANCELLED',
  'REFUNDED',
];
export const PAYMENT_METHODS = [
  'OFFLINE_WECHAT',
  'OFFLINE_ALIPAY',
  'BANK_TRANSFER',
  'CASH',
  'PAYPAL_MANUAL',
  'OTHER',
  'WECHAT_PAY',
  'ALIPAY',
  'PAYPAL',
];
class RegistrationPriceInput {
  @ApiProperty() @IsString() @Length(26, 26) eventId!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^[A-Za-z0-9_-]{1,30}$/)
  divisionCode?: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 500 })
  @IsInt()
  @Min(1)
  @Max(500)
  memberCount!: number;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(1, 20)
  memberNo?: string;
  @ApiProperty() @Matches(/^[A-Z]{3}$/) displayCurrency!: string;
}
export class RegistrationQuoteInputDto extends RegistrationPriceInput {
  @ApiPropertyOptional({ description: '修改或重提本场本人报名时传入原报名号' })
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^R\d{14}$/)
  registrationNo?: string;
}
export class RegistrationInputDto extends RegistrationPriceInput {
  @ApiPropertyOptional({ description: '已认领或有管理权限的乐团；graph 开关开启后可选' })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  teamId?: string;
  @ApiPropertyOptional({ description: '所属乐团在本赛事赛季的节目' })
  @IsOptional()
  @IsString()
  @Length(26, 26)
  showId?: string;
  @ApiProperty() @IsString() @Length(2, 100) teamName!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  organization?: string;
  @ApiProperty() @Matches(/^[A-Z]{2}$/) country!: string;
  @ApiProperty() @IsString() @Length(1, 50) city!: string;
  @ApiProperty() @IsString() @Length(2, 50) leaderName!: string;
  @ApiProperty({ type: PhoneDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PhoneDto)
  leaderPhone!: PhoneDto;
  @ApiProperty() @IsEmail() @MaxLength(254) leaderEmail!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  programTitle?: string;
  @ApiPropertyOptional({ type: Boolean, default: false })
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  needInvitationLetter?: boolean;
  @ApiPropertyOptional({ type: [String] })
  @ValidateIf((_o, v) => v !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @Length(26, 26, { each: true })
  attachments?: string[];
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(500)
  remark?: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      '队伍照片：以 REGISTRATION_ATTACHMENT 用途上传的私有 JPEG/PNG。仅报名人和审核人员可查看，不会自动公开；旧公开照片仅允许原报名保留',
  })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @Length(26, 26)
  teamPhotoFileId?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '队伍简介（供报名审核，最多 1000 字；不会自动公开）',
  })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(1000)
  teamIntro?: string | null;
}
export const REGISTRATION_DOCUMENT_KINDS = ['CERTIFICATE', 'JUDGE_AUDIO', 'OTHER'] as const;
export class RegistrationDocumentInputDto {
  @ApiProperty({
    enum: REGISTRATION_DOCUMENT_KINDS,
    description: 'CERTIFICATE 获奖证书；JUDGE_AUDIO 评委录音点评；OTHER 其他赛后资料',
  })
  @IsIn(REGISTRATION_DOCUMENT_KINDS)
  kind!: (typeof REGISTRATION_DOCUMENT_KINDS)[number];
  @ApiProperty({ description: '以 REGISTRATION_DOCUMENT 用途上传的私有文件' })
  @IsString()
  @Length(26, 26)
  fileId!: string;
  @ApiProperty() @IsString() @Length(1, 100) title!: string;
}
export class RegistrationDocumentViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: REGISTRATION_DOCUMENT_KINDS }) kind!: string;
  @ApiProperty() title!: string;
  @ApiProperty() name!: string;
  @ApiProperty() mime!: string;
  @ApiProperty({ type: 'integer' }) size!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}
export class RegistrationUpdateDto extends OmitType(RegistrationInputDto, ['eventId'] as const) {}
export class RegistrationQuoteDto {
  @ApiProperty({ enum: ['PER_TEAM', 'PER_PERSON'] }) feeUnit!: string;
  @ApiProperty({ type: 'integer' }) unitPriceBase!: number;
  @ApiProperty({ type: 'integer' }) quantity!: number;
  @ApiProperty({ type: 'integer' }) subtotalBase!: number;
  @ApiProperty({ type: Number, nullable: true }) discountRate!: number | null;
  @ApiProperty({ enum: ['NONE', 'OWN', 'MEMBER_NO'] }) discountSource!: string;
  @ApiProperty({ type: 'integer' }) finalBase!: number;
  @ApiProperty({ type: MoneyDto }) display!: MoneyDto;
  @ApiProperty() rateSnapshotId!: string;
  @ApiProperty({ type: String, format: 'date-time' }) rateUpdatedAt!: string;
}
export class RegistrationEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
  @ApiProperty() timezone!: string;
}
export class RegistrationDivisionDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class RegistrationViewDto {
  @ApiPropertyOptional({ type: String, nullable: true }) showId?: string | null;
  @ApiProperty({ type: String, nullable: true }) teamId!: string | null;
  @ApiProperty() no!: string;
  @ApiProperty({ enum: REGISTRATION_STATUSES }) status!: RegistrationStatus;
  @ApiProperty({ type: RegistrationEventDto }) event!: RegistrationEventDto;
  @ApiProperty() teamName!: string;
  @ApiProperty({ type: String, nullable: true }) organization!: string | null;
  @ApiProperty({ type: ContentCountryDto }) country!: ContentCountryDto;
  @ApiProperty() city!: string;
  @ApiProperty() leaderName!: string;
  @ApiProperty({ type: PhoneDto }) leaderPhone!: PhoneDto;
  @ApiProperty() leaderEmail!: string;
  @ApiProperty({ type: 'integer' }) memberCount!: number;
  @ApiProperty({ type: RegistrationDivisionDto, nullable: true })
  division!: RegistrationDivisionDto | null;
  @ApiProperty({ type: String, nullable: true }) programTitle!: string | null;
  @ApiProperty() needInvitationLetter!: boolean;
  @ApiProperty({ type: [FileViewDto] }) attachments!: FileViewDto[];
  @ApiProperty({ type: String, nullable: true }) memberNo!: string | null;
  @ApiProperty({ type: RegistrationQuoteDto }) quote!: RegistrationQuoteDto;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  paymentDeadlineAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) paymentInstructions!: string | null;
  @ApiProperty({ type: MoneyDto, nullable: true }) paidAmount!: MoneyDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) paidAt!: Date | null;
  @ApiProperty({ type: MoneyDto, nullable: true }) refundAmount!: MoneyDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) refundedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) rejectReason!: string | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  @ApiProperty({ type: String, nullable: true }) remark!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) approvedAt!: Date | null;
  @ApiProperty({ type: [TimelineDto] }) timeline!: TimelineDto[];
  @ApiProperty({ type: [CustomerServiceItemDto] }) customerServices!: CustomerServiceItemDto[];
  @ApiProperty({ type: ImageDto, nullable: true }) teamPhoto!: ImageDto | null;
  @ApiProperty({ type: String, nullable: true }) teamIntro!: string | null;
  @ApiProperty({
    type: [RegistrationDocumentViewDto],
    description: '赛后由组委会上传的证书、评委录音点评等',
  })
  documents!: RegistrationDocumentViewDto[];
  @ApiProperty({ type: String, nullable: true, description: '审核通过后关联的队伍档案' })
  teamSlug!: string | null;
}
export class AdminRegistrationDto extends RegistrationViewDto {
  @ApiPropertyOptional() publicationTeamName?: string;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  publication!: Record<string, unknown> | null;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() id!: string;
  @ApiProperty({ type: MemberUserDto }) user!: MemberUserDto;
  @ApiProperty({ type: String, nullable: true }) adminRemark!: string | null;
  @ApiProperty({ type: [TimelineDto] }) statusLogs!: TimelineDto[];
}
export class RegistrationPublicationDto {
  @ApiProperty({ enum: ['NONE', 'NAME'] }) @IsIn(['NONE', 'NAME']) mode!: 'NONE' | 'NAME';
  @ApiProperty({ description: '许可或撤回依据，仅后台可见' })
  @IsString()
  @Length(2, 500)
  reference!: string;
  @ApiProperty({ type: String, format: 'date-time' })
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}
export class MyRegistrationQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) lang?: string;
  @ApiPropertyOptional({ enum: REGISTRATION_STATUSES })
  @IsOptional()
  @IsIn(REGISTRATION_STATUSES)
  status?: RegistrationStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) eventId?: string;
}
export class RegistrationQueryDto extends MyRegistrationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) divisionCode?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  needInvitationLetter?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(254) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
}
export class RegistrationCancelDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(200)
  reason?: string;
}
export class RegistrationAdminPatchDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(500)
  adminRemark?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @Length(26, 26)
  teamId?: string | null;
}
export class OfflinePaymentDto {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  amount!: number;
  @ApiProperty() @Matches(/^[A-Z]{3}$/) currency!: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  amountBase?: number;
  @ApiProperty({ enum: PAYMENT_METHODS }) @IsIn(PAYMENT_METHODS) method!: RegistrationPaymentMethod;
  @ApiProperty({ type: String, format: 'date-time' })
  @IsISO8601({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  paidAt!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(200)
  remark?: string;
}
export class OfflineRefundDto {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @IsInt()
  @Min(0)
  @Max(2147483647)
  amount!: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 2147483647 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  amountBase?: number;
  @ApiProperty() @IsString() @Length(2, 200) remark!: string;
}
export class RegistrationTransitionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'CONFIRM_PAYMENT', 'CANCEL', 'REFUND'] })
  @IsIn(['APPROVE', 'REJECT', 'CONFIRM_PAYMENT', 'CANCEL', 'REFUND'])
  action!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(2, 200)
  reason?: string;
  @ApiPropertyOptional({ type: OfflinePaymentDto })
  @ValidateIf((_o, v) => v !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => OfflinePaymentDto)
  payment?: OfflinePaymentDto;
  @ApiPropertyOptional({ type: OfflineRefundDto })
  @ValidateIf((_o, v) => v !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => OfflineRefundDto)
  refund?: OfflineRefundDto;
}
export class RegistrationDivisionStatsDto {
  @ApiProperty({ type: String, nullable: true }) code!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty({ type: 'integer' }) teams!: number;
  @ApiProperty({ type: 'integer' }) members!: number;
}
export class RegistrationCountryStatsDto {
  @ApiProperty() country!: string;
  @ApiProperty({ type: 'integer' }) teams!: number;
}
export class RegistrationStatsDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) byStatus!: Record<
    string,
    number
  >;
  @ApiProperty({ type: [RegistrationDivisionStatsDto] })
  byDivision!: RegistrationDivisionStatsDto[];
  @ApiProperty({ type: [RegistrationCountryStatsDto] }) byCountry!: RegistrationCountryStatsDto[];
  @ApiProperty({ type: 'integer' }) confirmedTeams!: number;
  @ApiProperty({ type: 'integer' }) confirmedMembers!: number;
  @ApiProperty({ type: 'integer' }) paidBase!: number;
  @ApiProperty({ type: 'integer' }) refundBase!: number;
  @ApiProperty({ type: 'integer' }) netBase!: number;
}
