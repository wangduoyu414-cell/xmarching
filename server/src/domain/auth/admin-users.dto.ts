import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { UserRegisterChannel, UserStatus } from '../../generated/prisma/client';
import { TargetDto } from './user.dto';
import { MePhoneDto, MeEmailDto } from './user-response.dto';
import { MembershipViewDto } from '../memberships/dto';
export const USER_STATUSES = ['ACTIVE', 'DISABLED', 'DELETION_PENDING', 'DELETED'];
export const REGISTER_CHANNELS = [
  'SMS',
  'EMAIL',
  'WECHAT_OPEN',
  'WECHAT_MP',
  'QQ',
  'XHS',
  'GOOGLE',
  'APPLE',
];
export class AdminUsersQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(254) q?: string;
  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatus;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
  @ApiPropertyOptional({ enum: REGISTER_CHANNELS })
  @IsOptional()
  @IsIn(REGISTER_CHANNELS)
  registerChannel?: UserRegisterChannel;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  isMinor?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  isMember?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
}
export class AdminUserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'DISABLED'] }) @IsIn(['ACTIVE', 'DISABLED']) status!:
    'ACTIVE' | 'DISABLED';
  @ApiProperty() @IsString() @Length(2, 200) @Matches(/\S/) reason!: string;
}
export class AdminUserContactDto extends TargetDto {
  @ApiProperty() @IsBoolean() markVerified!: boolean;
  @ApiProperty() @IsString() @Length(2, 200) @Matches(/\S/) reason!: string;
}
export class UserStatsQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
  @ApiPropertyOptional({ enum: ['day', 'month'], default: 'day' }) @IsIn(['day', 'month']) groupBy:
    'day' | 'month' = 'day';
}
export class AdminUserItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() nickname!: string;
  @ApiProperty() realName!: string;
  @ApiProperty({ type: String, nullable: true }) phoneMasked!: string | null;
  @ApiProperty({ type: String, nullable: true }) emailMasked!: string | null;
  @ApiProperty({ type: String, nullable: true }) country!: string | null;
  @ApiProperty() occupation!: string;
  @ApiProperty() isMinor!: boolean;
  @ApiProperty({ enum: USER_STATUSES }) status!: string;
  @ApiProperty({ enum: REGISTER_CHANNELS }) registerChannel!: string;
  @ApiProperty() isMember!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) lastLoginAt!: Date | null;
}
export class UserCountsDto {
  @ApiProperty({ type: 'integer' }) orders!: number;
  @ApiProperty({ type: 'integer' }) registrations!: number;
  @ApiProperty({ type: 'integer' }) messages!: number;
}
export class AdminUserConsentDto {
  @ApiProperty() key!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) acceptedAt!: Date;
}
export class AdminUserDeletionDto {
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, format: 'date-time' }) scheduledAt!: Date;
}
export class AdminUserDetailDto extends AdminUserItemDto {
  @ApiProperty({ type: MePhoneDto, nullable: true }) phone!: MePhoneDto | null;
  @ApiProperty({ type: MeEmailDto, nullable: true }) email!: MeEmailDto | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) birthDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) region!: string | null;
  @ApiProperty() locale!: string;
  @ApiProperty({ type: String, nullable: true }) guardianName!: string | null;
  @ApiProperty({ type: MembershipViewDto, nullable: true }) membership!: MembershipViewDto | null;
  @ApiProperty({ type: UserCountsDto }) counts!: UserCountsDto;
  @ApiProperty({ type: [AdminUserConsentDto] }) consents!: AdminUserConsentDto[];
  @ApiProperty({ type: AdminUserDeletionDto, nullable: true })
  deletion!: AdminUserDeletionDto | null;
}
export class UserStatsSeriesDto {
  @ApiProperty() date!: string;
  @ApiProperty({ type: 'integer' }) newUsers!: number;
}
export class CountryCountDto {
  @ApiProperty() country!: string;
  @ApiProperty({ type: 'integer' }) count!: number;
}
export class OccupationCountDto {
  @ApiProperty() occupation!: string;
  @ApiProperty({ type: 'integer' }) count!: number;
}
export class AgeGroupCountDto {
  @ApiProperty({ enum: ['<14', '14-17', '18-24', '25-34', '35-44', '45-54', '55+'] })
  group!: string;
  @ApiProperty({ type: 'integer' }) count!: number;
}
export class LocaleCountDto {
  @ApiProperty() locale!: string;
  @ApiProperty({ type: 'integer' }) count!: number;
}
export class RegisterChannelCountDto {
  @ApiProperty() channel!: string;
  @ApiProperty({ type: 'integer' }) count!: number;
}
export class UserStatsDto {
  @ApiProperty({ type: [UserStatsSeriesDto] }) series!: UserStatsSeriesDto[];
  @ApiProperty({ type: [CountryCountDto] }) byCountry!: CountryCountDto[];
  @ApiProperty({ type: [OccupationCountDto] }) byOccupation!: OccupationCountDto[];
  @ApiProperty({ type: [AgeGroupCountDto] }) byAgeGroup!: AgeGroupCountDto[];
  @ApiProperty({ type: [LocaleCountDto] }) byLocale!: LocaleCountDto[];
  @ApiProperty({ type: [RegisterChannelCountDto] }) byRegisterChannel!: RegisterChannelCountDto[];
}
