import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  MembershipIdType,
  MembershipRole,
  MembershipStatus,
  MembershipType,
} from '../../generated/prisma/client';
import { PaginationDto } from '../../common/pagination';
import { PhoneDto, ConsentInputDto } from '../auth/user.dto';
const TYPES = ['INDIVIDUAL', 'ORGANIZATION'];
const ROLES = ['ENTHUSIAST', 'COACH_JUDGE', 'TEAM_LEADER', 'OTHER'];
const IDS = ['ID_CARD', 'PASSPORT', 'OTHER'];
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'REVOKED', 'WITHDRAWN'];
export class MembershipInputDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 30) levelCode?: string;
  @ApiProperty({ enum: TYPES }) @IsIn(TYPES) type!: MembershipType;
  @ApiProperty({ enum: ROLES }) @IsIn(ROLES) role!: MembershipRole;
  @ApiProperty() @IsString() @Length(2, 50) realName!: string;
  @ApiProperty({ enum: IDS }) @IsIn(IDS) idType!: MembershipIdType;
  @ApiProperty() @IsString() @Length(4, 100) idNumber!: string;
  @ApiPropertyOptional({ type: PhoneDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone?: PhoneDto;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @ApiProperty() @Matches(/^[A-Z]{2}$/) country!: string;
  @ApiProperty() @IsString() @Length(1, 100) region!: string;
  @ApiProperty() @IsString() @Length(1, 50) occupation!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) organizationName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) remark?: string;
  @ApiProperty({ type: [ConsentInputDto] })
  @IsArray()
  @ArrayMaxSize(2)
  @ArrayUnique((v: ConsentInputDto) => v.key)
  @ValidateNested({ each: true })
  @Type(() => ConsentInputDto)
  consents!: ConsentInputDto[];
}
export class MembershipQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
  @ApiPropertyOptional({ enum: STATUSES }) @IsOptional() @IsIn(STATUSES) status?: MembershipStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) levelCode?: string;
  @ApiPropertyOptional({ enum: TYPES }) @IsOptional() @IsIn(TYPES) type?: MembershipType;
  @ApiPropertyOptional({ enum: ROLES }) @IsOptional() @IsIn(ROLES) role?: MembershipRole;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(254) q?: string;
  @ApiPropertyOptional({
    description:
      'Inclusive start: YYYY-MM-DD at 00:00 Asia/Shanghai, or an ISO timestamp with timezone.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;
  @ApiPropertyOptional({
    description:
      'Inclusive end: the whole YYYY-MM-DD in Asia/Shanghai, or an exact ISO timestamp with timezone.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}
export class MembershipReviewDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) @IsIn(['APPROVE', 'REJECT']) action!:
    'APPROVE' | 'REJECT';
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 200) reason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 30) levelCode?: string;
}
export class MembershipRevokeDto {
  @ApiProperty() @IsString() @Length(2, 200) reason!: string;
}
export class MembershipRevealDto {
  @ApiProperty() @IsString() @Length(5, 200) reason!: string;
}
export class IdentityNumberDto {
  @ApiProperty() idNumber!: string;
}
export class MembershipLevelViewDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: Number, nullable: true }) registrationDiscountRate!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) validityMonths!: number | null;
  @ApiProperty() requiresReview!: boolean;
}
export class MemberLevelRefDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class MemberCountryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class MembershipViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: MemberLevelRefDto }) level!: MemberLevelRefDto;
  @ApiProperty({ enum: TYPES }) type!: string;
  @ApiProperty({ enum: ROLES }) role!: string;
  @ApiProperty() realName!: string;
  @ApiProperty({ enum: IDS }) idType!: string;
  @ApiProperty() idNumberMasked!: string;
  @ApiProperty({ type: PhoneDto, nullable: true }) phone!: PhoneDto | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: MemberCountryDto }) country!: MemberCountryDto;
  @ApiProperty() region!: string;
  @ApiProperty() occupation!: string;
  @ApiProperty({ type: String, nullable: true }) organizationName!: string | null;
  @ApiProperty({ type: String, nullable: true }) remark!: string | null;
  @ApiProperty({ enum: STATUSES }) status!: MembershipStatus;
  @ApiProperty({ type: String, nullable: true }) memberNo!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) validFrom!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) validTo!: Date | null;
  @ApiProperty({ type: String, nullable: true }) rejectReason!: string | null;
  @ApiProperty({ type: String, nullable: true }) revokeReason!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt!: Date | null;
}
export class MemberUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() nickname!: string;
}
export class TimelineDto {
  @ApiProperty() status!: string;
  @ApiProperty() action!: string;
  @ApiProperty({ type: String, format: 'date-time' }) at!: Date;
  @ApiProperty({ type: String, nullable: true }) remark!: string | null;
}
export class AdminMembershipDto extends MembershipViewDto {
  @ApiProperty({ type: MemberUserDto }) user!: MemberUserDto;
  @ApiProperty({ type: String, nullable: true }) reviewedByName!: string | null;
  @ApiProperty({ type: [TimelineDto] }) statusLogs!: TimelineDto[];
}
