import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/pagination';
export class MyEventsQueryDto extends OmitType(PaginationDto, ['sort'] as const) {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) lang?: string;
}
export class MyEventTeamDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
}
export class MyEventRegistrationDto {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
}
export class MyEventDeadlineDto {
  @ApiProperty({ enum: ['PAYMENT', 'REGISTRATION', 'CHECKLIST', 'EVENT_START'] }) kind!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ format: 'date-time' }) at!: string;
}
export class MyEventChecklistItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ format: 'date', description: '北京日历日期，不转换浏览器时区' }) dueDate!: string;
}
export class MyEventChecklistDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: 'integer' }) completed!: number;
  @ApiProperty({ type: 'integer' }) skipped!: number;
  @ApiProperty({ type: () => MyEventChecklistItemDto, nullable: true })
  nextItem!: MyEventChecklistItemDto | null;
}
export class MyEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date-time' }) startAt!: string;
  @ApiProperty({ format: 'date-time' }) endAt!: string;
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: () => MyEventTeamDto }) team!: MyEventTeamDto;
  @ApiProperty({ type: () => MyEventRegistrationDto }) registration!: MyEventRegistrationDto;
  @ApiProperty({ type: () => MyEventDeadlineDto, nullable: true })
  nextDeadline!: MyEventDeadlineDto | null;
  @ApiProperty({ type: () => MyEventChecklistDto, nullable: true })
  checklist!: MyEventChecklistDto | null;
  @ApiProperty() webHref!: string;
  @ApiProperty() learnHref!: string;
}
