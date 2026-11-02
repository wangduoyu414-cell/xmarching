import { TeamDetailDto, WorkPreviewDto } from '../../domain/review/review.dto';
import { ProductDetailDto } from '../../domain/products/product-public.dto';
import { EventDetailDto } from '../../domain/events/event-public.dto';
import { BaseDetailDto, ExpertDetailDto } from '../../domain/content/catalog-public.dto';
import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Response } from 'express';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { Previews } from '../../domain/content/preview';
import { ArticlePreviewDto } from '../../domain/content/article.dto';
import { PagePreviewDto } from '../../domain/content/page.dto';
import { SiteQuery } from './site.controller';
class PreviewQueryDto extends SiteQuery {
  @ApiProperty() @IsString() @Length(1, 2048) token!: string;
}
@ApiTags('Preview')
@Public()
@Controller('api/v1/preview')
export class PreviewsController {
  constructor(
    private readonly previews: Previews,
    private readonly settings: Settings,
  ) {}
  @Get(':type/:id')
  @ApiDataResponse([
    ArticlePreviewDto,
    PagePreviewDto,
    BaseDetailDto,
    ExpertDetailDto,
    EventDetailDto,
    ProductDetailDto,
    TeamDetailDto,
    WorkPreviewDto,
  ])
  async view(
    @Param('type') type: string,
    @Param('id') id: string,
    @Query() q: PreviewQueryDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return this.previews.view(type, id, q.token, await this.settings.language(req));
  }
}
