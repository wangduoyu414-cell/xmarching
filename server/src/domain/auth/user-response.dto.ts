import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class ConsentReqDto {
  @ApiProperty() key!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty() title!: string;
}
export class ImageDto {
  @ApiProperty() id!: string;
  @ApiProperty() url!: string;
  @ApiProperty({ type: 'integer', nullable: true }) width!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) height!: number | null;
  @ApiProperty() alt!: string;
}
export class MePhoneDto {
  @ApiProperty() countryCode!: string;
  @ApiProperty() number!: string;
  @ApiProperty() verified!: boolean;
}
export class MeEmailDto {
  @ApiProperty() address!: string;
  @ApiProperty() verified!: boolean;
}
export class MeMembershipDto {
  @ApiProperty() status!: string;
  @ApiProperty() levelName!: string;
  @ApiProperty({ type: String, nullable: true }) memberNo!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) validTo!: Date | null;
}
export class ScheduledDeletionDto {
  @ApiProperty({ type: String, format: 'date-time' }) scheduledAt!: Date;
}
export class MeDto {
  @ApiPropertyOptional() username?: string;
  @ApiProperty({
    description:
      'Age status for learning and community policies. Individual capabilities and permissions are checked separately.',
  })
  policyMinor!: boolean;
  @ApiProperty() id!: string;
  @ApiProperty() nickname!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) avatar!: ImageDto | null;
  @ApiProperty() realName!: string;
  @ApiProperty({ type: MePhoneDto, nullable: true }) phone!: MePhoneDto | null;
  @ApiProperty({ type: MeEmailDto, nullable: true }) email!: MeEmailDto | null;
  @ApiProperty({ format: 'date' }) birthDate!: string;
  @ApiProperty() occupation!: string;
  @ApiProperty({ type: String, nullable: true }) country!: string | null;
  @ApiProperty({ type: String, nullable: true }) region!: string | null;
  @ApiProperty() locale!: string;
  @ApiProperty({ type: String, nullable: true }) currency!: string | null;
  @ApiProperty() isMinor!: boolean;
  @ApiProperty() hasPassword!: boolean;
  @ApiProperty({ enum: ['ACTIVE', 'DELETION_PENDING'] }) status!: string;
  @ApiProperty({ type: MeMembershipDto, nullable: true }) membership!: MeMembershipDto | null;
  @ApiProperty({ type: [ConsentReqDto] }) pendingConsents!: ConsentReqDto[];
  @ApiProperty({ type: ScheduledDeletionDto, nullable: true })
  deletion!: ScheduledDeletionDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}
export class UserLoginResultDto {
  @ApiProperty({ type: MeDto }) user!: MeDto;
  @ApiProperty({ type: [ConsentReqDto] }) pendingConsents!: ConsentReqDto[];
}
export class StudentLoginResultDto extends UserLoginResultDto {
  @ApiPropertyOptional() teamId?: string;
  @ApiPropertyOptional({ enum: ['CONFIRMED', 'PENDING'] }) joinStatus?: 'CONFIRMED' | 'PENDING';
}
export class NeedRegisterDto {
  @ApiProperty({ enum: [true] }) needRegister!: true;
  @ApiProperty() registerTicket!: string;
  @ApiProperty({ enum: ['SMS', 'EMAIL'] }) channel!: string;
  @ApiProperty() targetMasked!: string;
  @ApiProperty({ type: 'integer' }) expiresIn!: number;
}
export class CodeCooldownDto {
  @ApiProperty({ type: 'integer' }) cooldownSeconds!: number;
}
export class VerifyOldResultDto {
  @ApiProperty() ticket!: string;
  @ApiProperty({ type: 'integer' }) expiresIn!: number;
}
export class DeletionBlockerDto {
  @ApiPropertyOptional() driveOrder?: boolean;
  @ApiProperty({
    enum: ['ORDER', 'REGISTRATION', 'LEARN_ORDER', 'MARKET_ORDER', 'CREATOR_SETTLEMENT'],
  })
  type!: string;
  @ApiProperty() refNo!: string;
  @ApiProperty() status!: string;
}
export class DeletionStateDto {
  @ApiProperty({ enum: ['NONE', 'PENDING'] }) status!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) scheduledAt!: Date | null;
  @ApiProperty({ type: [DeletionBlockerDto] }) blockers!: DeletionBlockerDto[];
}
