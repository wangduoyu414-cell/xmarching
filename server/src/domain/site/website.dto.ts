import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class StoryNodeDto {
  @ApiProperty({ description: 'Four digits or empty for the network illustration' })
  @Matches(/^(?:\d{4})?$/)
  year!: string;
  @ApiProperty() @IsString() @MaxLength(160) title!: string;
  @ApiProperty() @IsString() @MaxLength(1200) text!: string;
}
export class WebsiteEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
}

const actions = ['save', 'reset', 'discard', 'publish', 'restore'] as const;
export class WebsiteWriteDto {
  @ApiPropertyOptional({ type: [StoryNodeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => StoryNodeDto)
  nodes?: StoryNodeDto[];
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/) eventId?: string;
  @ApiProperty({ enum: actions }) @IsIn(actions) action!: (typeof actions)[number];
  @ApiProperty() @IsInt() @Min(0) version!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(3000) text?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  fileId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) alt?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  revisionId?: string;
}
export class WebsiteValueDto {
  @ApiPropertyOptional({ type: [StoryNodeDto] }) nodes?: StoryNodeDto[];
  @ApiPropertyOptional() eventId?: string;
  @ApiPropertyOptional() eventSlug?: string;
  @ApiPropertyOptional() text?: string;
  @ApiPropertyOptional() fileId?: string;
  @ApiPropertyOptional() alt?: string;
  @ApiPropertyOptional() url?: string;
  @ApiPropertyOptional() reset?: boolean;
}
export class WebsiteLiveDto {
  @ApiProperty() slot!: string;
  @ApiProperty({ type: WebsiteValueDto }) value!: WebsiteValueDto;
}
export class WebsiteFieldDto {
  @ApiProperty() slot!: string;
  @ApiProperty() group!: string;
  @ApiProperty() label!: string;
  @ApiProperty() original!: string;
  @ApiPropertyOptional() aspect?: string;
  @ApiProperty() restricted!: boolean;
  @ApiProperty() version!: number;
  @ApiPropertyOptional({ type: WebsiteValueDto }) draft?: WebsiteValueDto;
  @ApiPropertyOptional({ type: WebsiteValueDto }) live?: WebsiteValueDto;
}
export class WebsiteRevisionDto {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: 'date-time' }) publishedAt!: Date;
  @ApiProperty({ type: WebsiteValueDto }) value!: WebsiteValueDto;
}
export class WebsiteFileReferenceDto {
  @ApiProperty() locale!: string;
  @ApiProperty() slot!: string;
  @ApiProperty() label!: string;
  @ApiProperty() live!: boolean;
  @ApiProperty() draft!: boolean;
  @ApiProperty({ type: [Number] }) historyVersions!: number[];
}
