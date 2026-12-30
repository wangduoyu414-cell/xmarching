import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
const fields = ['title', 'summary', 'content'] as const;
export class NewsSelectionDto {
  @ApiProperty({ type: [String], minItems: 1, maxItems: 20 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/, { each: true })
  ids!: string[];
}
export class NewsPreviewDto extends NewsSelectionDto {
  @ApiProperty({ enum: fields }) @IsIn(fields) field!: (typeof fields)[number];
  @ApiProperty() @IsString() @Length(2, 16) locale!: string;
  @ApiProperty() @IsString() @Length(1, 120) @Matches(/\S/) find!: string;
  @ApiProperty() @IsString() @MaxLength(240) replacement!: string;
}
export class NewsRevisionItemDto {
  @ApiProperty() articleId!: string;
  @ApiProperty() title!: string;
  @ApiPropertyOptional() fromDraft?: boolean;
  @ApiProperty() before!: string;
  @ApiProperty() after!: string;
  @ApiProperty() status!: string;
  @ApiProperty() baseVersion!: number;
  @ApiProperty() draftVersion!: number;
}
export class NewsPreviewResultDto {
  @ApiProperty() batchId!: string;
  @ApiProperty({ type: [NewsRevisionItemDto] }) items!: NewsRevisionItemDto[];
}
export class NewsReceiptDto {
  @ApiProperty() batchId!: string;
  @ApiProperty() articleId!: string;
  @ApiProperty() field!: string;
  @ApiProperty() locale!: string;
  @ApiProperty() status!: string;
  @ApiProperty() baseVersion!: number;
  @ApiProperty() draftVersion!: number;
  @ApiProperty() createdAt!: Date;
}
