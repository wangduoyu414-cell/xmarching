import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
export class EventFollowDto {
  @ApiProperty() following!: boolean;
  @ApiProperty({ type: 'integer' }) followers!: number;
}
export class EventNotifyInputDto {
  @ApiProperty({ description: '发给关注者的更新说明，例如“章程已更新，请重新下载”' })
  @IsString()
  @Length(2, 300)
  message!: string;
}
export class EventNotifyResultDto {
  @ApiProperty({ type: 'integer' }) sent!: number;
}
