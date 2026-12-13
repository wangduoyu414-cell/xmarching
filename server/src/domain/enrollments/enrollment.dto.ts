import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDefined,
  IsEmail,
  IsIn,
  IsInt,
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
import { PaginationDto } from '../../common/pagination';
import { PhoneDto } from '../auth/user.dto';
import { MoneyDto } from '../content/shared.dto';
import { CustomerServiceItemDto } from '../content/customer-services.dto';
import { MemberUserDto, TimelineDto } from '../memberships/dto';
import { PAYMENT_METHODS, REGISTRATION_STATUSES } from '../registrations/registration.dto';

export const PARTICIPANT_ID_TYPES = [
  'ID_CARD',
  'PASSPORT',
  'HK_MACAO_PERMIT',
  'TAIWAN_PERMIT',
  'OTHER',
] as const;
export class EnrollmentParticipantInputDto {
  @ApiProperty() @IsString() @Length(1, 50) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date', description: 'YYYY-MM-DD' })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthDate?: string | null;
  @ApiPropertyOptional({ enum: ['MALE', 'FEMALE'] })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsIn(['MALE', 'FEMALE'])
  gender?: 'MALE' | 'FEMALE' | null;
  @ApiPropertyOptional({ enum: PARTICIPANT_ID_TYPES })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsIn(PARTICIPANT_ID_TYPES)
  idType?: (typeof PARTICIPANT_ID_TYPES)[number] | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '证件号，加密保存，界面只显示部分字符',
  })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @Matches(/^[A-Za-z0-9()（）-]{4,40}$/)
  idNumber?: string | null;
}
export class EnrollmentInputDto {
  @ApiProperty({ description: '培训或研学文章 ID（文章需开启在线报名）' })
  @IsString()
  @Length(26, 26)
  articleId!: string;
  @ApiProperty() @IsString() @Length(2, 50) contactName!: string;
  @ApiProperty({ type: PhoneDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PhoneDto)
  contactPhone!: PhoneDto;
  @ApiPropertyOptional({ type: String, nullable: true })
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsEmail()
  @MaxLength(254)
  contactEmail?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: '学校、乐团或单位' })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(100)
  organization?: string | null;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  participantCount!: number;
  @ApiPropertyOptional({
    type: [EnrollmentParticipantInputDto],
    description: '活动要求逐人登记时，按人数填写',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EnrollmentParticipantInputDto)
  participants?: EnrollmentParticipantInputDto[];
  @ApiPropertyOptional({ type: String, nullable: true })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(500)
  remark?: string | null;
}
export class EnrollmentActivityDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() title!: string;
  @ApiProperty() category!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) startAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) endAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) timezone!: string | null;
  @ApiProperty() location!: string;
}
export class EnrollmentParticipantDto {
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) birthDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) gender!: string | null;
  @ApiProperty({ type: String, nullable: true }) idType!: string | null;
  @ApiProperty({ type: String, nullable: true }) idNumberMasked!: string | null;
}
export class EnrollmentQuoteDto {
  @ApiProperty({ type: 'integer' }) unitPriceBase!: number;
  @ApiProperty({ type: 'integer' }) quantity!: number;
  @ApiProperty({ type: 'integer' }) finalBase!: number;
  @ApiProperty({ type: MoneyDto }) display!: MoneyDto;
}
const REFUND_STATUSES = ['REFUND_PENDING', 'REFUNDED'] as const;
export class EnrollmentViewDto {
  @ApiProperty() no!: string;
  @ApiProperty({ enum: REGISTRATION_STATUSES }) status!: string;
  @ApiProperty({ type: EnrollmentActivityDto }) activity!: EnrollmentActivityDto;
  @ApiProperty() contactName!: string;
  @ApiProperty({ type: PhoneDto }) contactPhone!: PhoneDto;
  @ApiProperty({ type: String, nullable: true }) contactEmail!: string | null;
  @ApiProperty({ type: String, nullable: true }) organization!: string | null;
  @ApiProperty({ type: 'integer' }) participantCount!: number;
  @ApiProperty({ type: [EnrollmentParticipantDto] }) participants!: EnrollmentParticipantDto[];
  @ApiProperty({ type: String, nullable: true }) remark!: string | null;
  @ApiProperty({ type: EnrollmentQuoteDto }) quote!: EnrollmentQuoteDto;
  @ApiProperty({ type: String, nullable: true }) paymentInstructions!: string | null;
  @ApiProperty({ type: String, nullable: true }) rejectReason!: string | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) approvedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) paidAt!: Date | null;
  @ApiProperty({ enum: REFUND_STATUSES, nullable: true })
  refundStatus!: (typeof REFUND_STATUSES)[number] | null;
  @ApiProperty({ type: 'integer', nullable: true }) refundAmountBase!: number | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) refundedAt!: Date | null;
  @ApiProperty({ type: [TimelineDto] }) timeline!: TimelineDto[];
  @ApiProperty({ type: [CustomerServiceItemDto] }) customerServices!: CustomerServiceItemDto[];
}
export class AdminEnrollmentSummaryDto extends EnrollmentViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: MemberUserDto }) user!: MemberUserDto;
}
export class AdminEnrollmentDto extends AdminEnrollmentSummaryDto {
  @ApiPropertyOptional({ type: String, nullable: true }) adminRemark?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) paymentMethod?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) paymentRemark?: string | null;
  @ApiPropertyOptional() refundReference?: string;
  @ApiPropertyOptional() refundedBy?: string;
}
export class MyEnrollmentQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) lang?: string;
  @ApiPropertyOptional({ enum: REGISTRATION_STATUSES })
  @IsOptional()
  @IsIn(REGISTRATION_STATUSES)
  status?: string;
}
export class AdminEnrollmentQueryDto extends MyEnrollmentQueryDto {
  @ApiPropertyOptional({ enum: REFUND_STATUSES })
  @IsOptional()
  @IsIn(REFUND_STATUSES)
  refundStatus?: (typeof REFUND_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) articleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
}
export const REFUND_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,99}$/;
export class EnrollmentRefundDto {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    description: 'Full amount already returned offline, in CNY fen.',
  })
  @IsInt()
  @Min(1)
  refundAmountBase!: number;

  @ApiProperty({
    minLength: 3,
    maxLength: 100,
    description: 'Unique offline refund receipt or transaction number.',
  })
  @IsString()
  @Length(3, 100)
  @Matches(REFUND_REFERENCE)
  refundReference!: string;
}
export class EnrollmentTransitionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'CONFIRM_PAYMENT', 'CANCEL'] })
  @IsIn(['APPROVE', 'REJECT', 'CONFIRM_PAYMENT', 'CANCEL'])
  action!: 'APPROVE' | 'REJECT' | 'CONFIRM_PAYMENT' | 'CANCEL';
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(2, 200)
  reason?: string;
  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(200)
  paymentRemark?: string;
}
export class EnrollmentAdminPatchDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(500)
  adminRemark?: string;
}
export class EnrollmentCancelDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(200)
  reason?: string;
}
