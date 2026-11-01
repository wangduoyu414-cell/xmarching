import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ImageDto } from '../auth/user-response.dto';
export const CS_SCENES = ['GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP'] as const;
export class CustomerServicesQueryDto {
  @ApiPropertyOptional({ enum: CS_SCENES, default: 'GENERAL' })
  @IsOptional()
  @IsIn(CS_SCENES)
  scene: string = 'GENERAL';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
}
export class CustomerServiceItemDto {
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
