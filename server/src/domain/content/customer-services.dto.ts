import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, Matches } from 'class-validator';
import { ImageDto } from '../auth/user-response.dto';
export const CS_SCENES = [
  'GENERAL',
  'EVENT',
  'TRAINING',
  'SHOP',
  'MEMBERSHIP',
  'COURSE',
  'ORG',
] as const;
export class CustomerServicesQueryDto {
  @ApiPropertyOptional({
    description: '公开商品、赛事、培训文章、课程或机构的 ID；用于客服识别咨询对象',
  })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  targetId?: string;
  @ApiPropertyOptional({ enum: CS_SCENES, default: 'GENERAL' })
  @IsOptional()
  @IsIn(CS_SCENES)
  scene: string = 'GENERAL';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
}
export class CustomerServiceItemDto {
  @ApiProperty({ type: String, nullable: true }) contactUrl!: string | null;
  @ApiProperty({
    description: '仅明确成年用户且 cs.softPrompt 允许时为 true；前端每浏览器仅提示一次',
  })
  softPromptAllowed!: boolean;
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) avatar!: ImageDto | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) wechatId!: string | null;
  @ApiProperty({ type: ImageDto, nullable: true }) wechatQr!: ImageDto | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty() workingHours!: string;
  @ApiProperty({ type: [String] }) languages!: string[];
  @ApiProperty() autoReply!: string;
}
