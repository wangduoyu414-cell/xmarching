import { ApiProperty } from '@nestjs/swagger';
export class AdminRoleRefDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class AdminRoleDetailRefDto extends AdminRoleRefDto {
  @ApiProperty() id!: string;
}
export class AdminMeDto {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ type: [AdminRoleRefDto] }) roles!: AdminRoleRefDto[];
  @ApiProperty({ type: [String] }) permissions!: string[];
  @ApiProperty() totpEnabled!: boolean;
  @ApiProperty() mustChangePassword!: boolean;
}
export class AdminSessionDto {
  @ApiProperty({ type: AdminMeDto, nullable: true }) admin!: AdminMeDto | null;
}

export class AdminLoginResultDto {
  @ApiProperty({ type: AdminMeDto }) admin!: AdminMeDto;
}
export class MfaRequiredDto {
  @ApiProperty({ enum: [true] }) mfaRequired!: true;
  @ApiProperty() mfaTicket!: string;
}
export class TotpSetupDto {
  @ApiProperty() secret!: string;
  @ApiProperty() otpauthUrl!: string;
}
export class TemporaryPasswordDto {
  @ApiProperty() temporaryPassword!: string;
}
export class RoleDto {
  @ApiProperty() id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: [String] }) permissions!: string[];
  @ApiProperty() builtIn!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export class AdminListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ enum: ['ACTIVE', 'DISABLED'] }) status!: string;
  @ApiProperty() totpEnabled!: boolean;
  @ApiProperty() mustChangePassword!: boolean;
  @ApiProperty({ type: 'integer' }) failedLoginCount!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) lockedUntil!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) lastLoginAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) lastLoginIp!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export class AdminDetailDto extends AdminListItemDto {
  @ApiProperty({ type: [AdminRoleDetailRefDto] }) roles!: AdminRoleDetailRefDto[];
}
export class AuditLogDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) adminId!: string | null;
  @ApiProperty() action!: string;
  @ApiProperty() resourceType!: string;
  @ApiProperty({ type: String, nullable: true }) resourceId!: string | null;
  @ApiProperty({ nullable: true, additionalProperties: true }) before!: object | null;
  @ApiProperty({ nullable: true, additionalProperties: true }) after!: object | null;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty() ip!: string;
  @ApiProperty() ua!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
