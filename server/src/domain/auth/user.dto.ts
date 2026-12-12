import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsDefined,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
export const CHANNELS = ['SMS', 'EMAIL'] as const;
export type Channel = (typeof CHANNELS)[number];
export const SCENES = [
  'LOGIN',
  'REGISTER',
  'RESET_PASSWORD',
  'VERIFY_OLD',
  'VERIFY_NEW',
  'VERIFY_CONTACT',
  'DELETE_ACCOUNT',
  'BIND',
  'GUARDIAN_REGISTER',
  'GUARDIAN_RESET',
] as const;
export type CodeScene = (typeof SCENES)[number];
export class PhoneDto {
  @ApiProperty() @Matches(/^\+\d{1,4}$/) countryCode!: string;
  @ApiProperty() @Matches(/^\d{4,14}$/) number!: string;
}
export class TargetDto {
  @ApiProperty({ enum: CHANNELS }) @IsIn(CHANNELS) channel!: Channel;
  @ApiPropertyOptional({ type: PhoneDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone?: PhoneDto;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
}
export class SendCodeDto extends TargetDto {
  @ApiPropertyOptional({
    description:
      'Required for GUARDIAN_REGISTER and GUARDIAN_RESET. Codes are bound to this student login name.',
  })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_.-]{2,50}$/)
  username?: string;
  @ApiProperty({ enum: SCENES }) @IsIn(SCENES) scene!: CodeScene;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2048) captchaTicket?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) bindTicket?: string;
}
export class VerifyDto {
  @ApiProperty({ enum: CHANNELS }) @IsIn(CHANNELS) channel!: Channel;
  @ApiProperty() @Matches(/^\d{6}$/) code!: string;
}
export class IdentifierDto {
  @ApiProperty({ enum: ['PHONE', 'EMAIL', 'USERNAME'] })
  @IsIn(['PHONE', 'EMAIL', 'USERNAME'])
  type!: 'PHONE' | 'EMAIL' | 'USERNAME';
  @ApiPropertyOptional({ type: PhoneDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone?: PhoneDto;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_.-]{2,50}$/)
  username?: string;
}
export class UserLoginDto {
  @ApiProperty({ enum: ['SMS_CODE', 'EMAIL_CODE', 'PASSWORD'] })
  @IsIn(['SMS_CODE', 'EMAIL_CODE', 'PASSWORD'])
  method!: 'SMS_CODE' | 'EMAIL_CODE' | 'PASSWORD';
  @ApiPropertyOptional({ type: PhoneDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone?: PhoneDto;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{6}$/) code?: string;
  @ApiPropertyOptional({ type: IdentifierDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => IdentifierDto)
  identifier?: IdentifierDto;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 128) password?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2048) captchaTicket?: string;
}
export class ConsentInputDto {
  @ApiProperty({
    enum: [
      'USER_AGREEMENT',
      'PRIVACY_POLICY',
      'GUARDIAN_NOTICE',
      'MEMBERSHIP_NOTICE',
      'ID_INFO_NOTICE',
    ],
  })
  @IsIn([
    'USER_AGREEMENT',
    'PRIVACY_POLICY',
    'GUARDIAN_NOTICE',
    'MEMBERSHIP_NOTICE',
    'ID_INFO_NOTICE',
  ])
  key!:
    | 'USER_AGREEMENT'
    | 'PRIVACY_POLICY'
    | 'GUARDIAN_NOTICE'
    | 'MEMBERSHIP_NOTICE'
    | 'ID_INFO_NOTICE';
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}
export class GuardianDto {
  @ApiProperty() @IsString() @Length(2, 50) name!: string;
  @ApiProperty({ type: PhoneDto }) @ValidateNested() @Type(() => PhoneDto) phone!: PhoneDto;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) consentVersion!: number;
}
export class ProfileDto {
  @ApiProperty() @IsString() @Length(2, 50) realName!: string;
  @ApiProperty() @IsString() @Length(2, 30) nickname!: string;
  @ApiProperty({ format: 'date' }) @Matches(/^\d{4}-\d{2}-\d{2}$/) birthDate!: string;
  @ApiProperty() @IsString() @Length(1, 50) occupation!: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  region?: string | null;
  @ApiPropertyOptional({ type: GuardianDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => GuardianDto)
  guardian?: GuardianDto;
}
export class RegisterDto extends ProfileDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(40, 128) registerTicket?: string;
  @ApiPropertyOptional({ type: VerifyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => VerifyDto)
  verify?: VerifyDto;
  @ApiProperty({ type: PhoneDto }) @ValidateNested() @Type(() => PhoneDto) phone!: PhoneDto;
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @IsString() @Length(1, 32) password!: string;
  @ApiProperty({ type: [ConsentInputDto] })
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique((x: ConsentInputDto) => x.key)
  @ValidateNested({ each: true })
  @Type(() => ConsentInputDto)
  consents!: ConsentInputDto[];
}
export class StudentGuardianDto {
  @ApiProperty({ type: PhoneDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone!: PhoneDto;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) consentVersion!: number;
}
export class StudentRegisterDto extends PickType(RegisterDto, [
  'nickname',
  'birthDate',
  'password',
  'consents',
  'verify',
  'registerTicket',
] as const) {
  @ApiProperty({ pattern: '^(?![0-9]+$)[A-Za-z0-9_.-]{2,50}$' })
  @Matches(/^(?![0-9]+$)[A-Za-z0-9_.-]{2,50}$/)
  username!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 50) realName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 50) occupation?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @ApiPropertyOptional({ type: PhoneDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PhoneDto)
  phone?: PhoneDto;
  @ApiPropertyOptional({
    type: StudentGuardianDto,
    description:
      'Required below max(14, minorAgeThreshold). Use a GUARDIAN_REGISTER SMS code in verify.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => StudentGuardianDto)
  guardian?: StudentGuardianDto;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Za-z0-9_-]{1,128}$/) inviteCode?: string;
}
export class UpdateMeDto extends PartialType(ProfileDto) {
  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  avatarFileId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) locale?: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  currency?: string | null;
}
export class ResetPasswordDto extends TargetDto {
  @ApiPropertyOptional({
    description: 'With username, require GUARDIAN_RESET SMS for the verified guardian phone.',
  })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_.-]{2,50}$/)
  username?: string;
  @ApiProperty() @Matches(/^\d{6}$/) code!: string;
  @ApiProperty() @IsString() @Length(1, 32) newPassword!: string;
}
export class ChangePasswordDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 128) oldPassword?: string;
  @ApiPropertyOptional({ type: VerifyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => VerifyDto)
  verify?: VerifyDto;
  @ApiProperty() @IsString() @Length(1, 32) newPassword!: string;
}
export class ChangePhoneDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) ticket?: string;
  @ApiProperty({ type: PhoneDto }) @ValidateNested() @Type(() => PhoneDto) phone!: PhoneDto;
  @ApiProperty() @Matches(/^\d{6}$/) code!: string;
}
export class ChangeEmailDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) ticket?: string;
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @Matches(/^\d{6}$/) code!: string;
}
export class AcceptConsentsDto {
  @ApiProperty({ type: [ConsentInputDto] })
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique((x: ConsentInputDto) => x.key)
  @ValidateNested({ each: true })
  @Type(() => ConsentInputDto)
  items!: ConsentInputDto[];
}
export class DeleteAccountDto extends VerifyDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
