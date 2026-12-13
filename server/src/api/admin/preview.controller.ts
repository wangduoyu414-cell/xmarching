import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, Length, Min, ValidateIf } from 'class-validator';
import { AdminAudience } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Previews, PREVIEW_TYPES, PreviewType } from '../../domain/content/preview';
class PreviewInputDto {
  @ApiProperty({ enum: PREVIEW_TYPES }) @IsIn(PREVIEW_TYPES) type!: PreviewType;
  @ApiProperty() @IsString() @Length(1, 64) id!: string;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description: 'Expected event version for event previews.',
  })
  @ValidateIf(
    (input: PreviewInputDto) =>
      input.eventVersion !== undefined || input.draftVersion !== undefined,
  )
  @IsInt()
  @Min(0)
  eventVersion?: number;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description: 'Expected editorial revision for an event. Requires eventVersion.',
  })
  @ValidateIf((_input, value) => value !== undefined)
  @IsInt()
  @Min(0)
  draftVersion?: number;
}
class PreviewTokenDto {
  @ApiProperty() token!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
  @ApiProperty() previewPath!: string;
}
@ApiTags('Preview')
@AdminAudience()
@Controller('api/admin/v1/preview-tokens')
export class AdminPreviewsController {
  constructor(private readonly previews: Previews) {}
  @Post()
  @HttpCode(200)
  @ApiDataResponse(PreviewTokenDto)
  issue(@Body() input: PreviewInputDto, @Req() req: HttpRequest) {
    const { type, id, eventVersion, draftVersion } = input;
    return this.previews.issue(type, id, req.principal!, { eventVersion, draftVersion });
  }
}
