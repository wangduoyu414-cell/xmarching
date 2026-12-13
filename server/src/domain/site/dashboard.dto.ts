import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional } from 'class-validator';
export class DashboardQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
}
export class DashboardUsersDto {
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: 'integer' }) newInRange!: number;
}
export class DashboardMembershipsDto {
  @ApiProperty({ type: 'integer' }) pending!: number;
  @ApiProperty({ type: 'integer' }) approved!: number;
}
export class DashboardRegistrationsDto {
  @ApiProperty({ type: 'integer' }) submitted!: number;
  @ApiProperty({ type: 'integer' }) awaitingPayment!: number;
  @ApiProperty({ type: 'integer' }) confirmedInRange!: number;
}
export class DashboardOrdersDto {
  @ApiProperty({ type: 'integer' }) pendingConfirm!: number;
  @ApiProperty({ type: 'integer' }) awaitingPayment!: number;
  @ApiProperty({ type: 'integer' }) paidInRange!: number;
}
export class DashboardRevenueDto {
  @ApiProperty({ type: 'integer' }) ordersNetBase!: number;
  @ApiProperty({ type: 'integer' }) registrationsNetBase!: number;
}
export class DashboardMessagesDto {
  @ApiProperty({ type: 'integer' }) pending!: number;
}
export class DashboardVotesDto {
  @ApiProperty({ type: 'integer' }) validToday!: number;
  @ApiProperty({ type: 'integer' }) flaggedPending!: number;
}
export class DashboardSmsDto {
  @ApiProperty({ type: 'integer' }) sentToday!: number;
  @ApiProperty({ type: 'integer' }) dailyCap!: number;
}
export class DashboardFxDto {
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty() stale!: boolean;
  @ApiProperty() locked!: boolean;
}
export class DashboardTranslationDto {
  @ApiProperty() locale!: string;
  @ApiProperty({ type: 'integer' }) missing!: number;
  @ApiProperty({ type: 'integer' }) outdated!: number;
}
export class DashboardDto {
  @ApiProperty({ type: DashboardUsersDto }) users!: DashboardUsersDto;
  @ApiProperty({ type: DashboardMembershipsDto }) memberships!: DashboardMembershipsDto;
  @ApiProperty({ type: DashboardRegistrationsDto }) registrations!: DashboardRegistrationsDto;
  @ApiProperty({ type: DashboardOrdersDto }) orders!: DashboardOrdersDto;
  @ApiProperty({ type: DashboardRevenueDto }) revenue!: DashboardRevenueDto;
  @ApiProperty({ type: DashboardMessagesDto }) messages!: DashboardMessagesDto;
  @ApiProperty({ type: DashboardVotesDto }) votes!: DashboardVotesDto;
  @ApiProperty({ type: DashboardSmsDto }) sms!: DashboardSmsDto;
  @ApiPropertyOptional({ type: DashboardFxDto }) fx?: DashboardFxDto;
  @ApiProperty({ type: [DashboardTranslationDto] }) translations!: DashboardTranslationDto[];
}
