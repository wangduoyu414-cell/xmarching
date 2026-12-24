import { PublicContentQueryDto } from '../content/shared.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PlanListQueryDto } from '../ecosystem/shared.dto';
export class CheckInQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @IsDateString() date?: string;
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectionCode?: string;
}
export class MyCheckInQueryDto extends CheckInQueryDto {
  @ApiPropertyOptional({ enum: ['true'] })
  @IsOptional()
  @IsIn(['true'])
  practiceOnly?: 'true';
}
export class AttendanceMemberDto {
  @ApiProperty() userId!: string;
  @ApiProperty() nickname!: string;
  @ApiPropertyOptional() sectionCode?: string;
  @ApiProperty({ type: 'integer' }) expected!: number;
  @ApiProperty({ type: 'integer' }) checkedIn!: number;
  @ApiProperty({ type: 'integer' }) leaveCount!: number;
  @ApiProperty({ type: 'integer' }) required!: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) attendanceRate!: number;
}
export class AttendanceRankDto {
  @ApiProperty() name!: string;
  @ApiProperty({ type: 'integer' }) rank!: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) attendanceRate!: number;
}
export class TeamAttendanceDto {
  @ApiProperty({
    type: [AttendanceRankDto],
    description: '仅本团内、且个人排行和昵称策略都允许的成员',
  })
  ranking!: AttendanceRankDto[];
  @ApiProperty() teamId!: string;
  @ApiProperty({ format: 'date' }) weekStart!: string;
  @ApiProperty({ format: 'date' }) weekEnd!: string;
  @ApiProperty({ type: [String] }) trainingDates!: string[];
  @ApiProperty({ type: 'integer' }) expected!: number;
  @ApiProperty({ type: 'integer' }) checkedIn!: number;
  @ApiProperty({ type: 'integer' }) leaveCount!: number;
  @ApiProperty({ type: 'integer' }) required!: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) attendanceRate!: number;
  @ApiProperty({ type: [AttendanceMemberDto], description: '仅有权老师和后台返回逐人明细' })
  members!: AttendanceMemberDto[];
}

export class TeamAttendanceRankDto extends AttendanceRankDto {
  @ApiProperty() teamId!: string;
  @ApiProperty({ format: 'date' }) weekStart!: string;
  @ApiProperty({ format: 'date' }) weekEnd!: string;
}

export class CheckInWallQueryDto {
  @ApiPropertyOptional({ enum: ['TEAM', 'SELF', 'CAMP'], default: 'SELF' })
  @IsOptional()
  @IsIn(['TEAM', 'SELF', 'CAMP'])
  scopeType?: 'TEAM' | 'SELF' | 'CAMP';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) scopeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) sectionCode?: string;
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @IsDateString() date?: string;
}

export class TeamRankingQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @IsDateString() date?: string;
}
