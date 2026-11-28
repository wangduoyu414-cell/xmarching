import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  ArrayMaxSize,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class LearnCourseConfigInputDto {
  @ApiProperty({ enum: ['FREE', 'LOGIN', 'MEMBER', 'PAID', 'GROUP'] })
  @IsIn(['FREE', 'LOGIN', 'MEMBER', 'PAID', 'GROUP'])
  access!: 'FREE' | 'LOGIN' | 'MEMBER' | 'PAID' | 'GROUP';
  @ApiProperty({ maxLength: 100 }) @IsString() @MaxLength(100) system!: string;
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  priceRef?: string;
  @ApiProperty({ type: String, isArray: true })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  skillNodeIds!: string[];
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  avatarId?: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class LearnCourseConfigDto {
  @ApiProperty() courseId!: string;
  @ApiProperty({ enum: ['FREE', 'LOGIN', 'MEMBER', 'PAID', 'GROUP'] }) access!: string;
  @ApiProperty() system!: string;
  @ApiPropertyOptional() priceRef?: string;
  @ApiProperty({ type: String, isArray: true }) skillNodeIds!: string[];
  @ApiPropertyOptional() avatarId?: string;
  @ApiProperty({ type: String, isArray: true }) stageIds!: string[];
  @ApiProperty({ type: 'integer' }) version!: number;
}
