import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, Length } from 'class-validator';
import { AdminAudience } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Previews, PREVIEW_TYPES, PreviewType } from '../../domain/content/preview';
class PreviewInputDto {
  @ApiProperty({ enum: PREVIEW_TYPES }) @IsIn(PREVIEW_TYPES) type!: PreviewType;
  @ApiProperty() @IsString() @Length(1, 64) id!: string;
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
    return this.previews.issue(input.type, input.id, req.principal!);
  }
}
