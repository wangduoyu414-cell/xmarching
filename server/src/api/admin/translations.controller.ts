import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Translations } from '../../domain/content/translations';
import {
  TranslationInputDto,
  TranslationTaskDto,
  TranslationReviewDto,
  TranslationOverviewQueryDto,
  TranslationOverviewDto,
} from '../../domain/content/translation.dto';
@ApiTags('Translations')
@AdminAudience()
@RequirePermissions('translation:run')
@TransactionalAudit()
@Controller('api/admin/v1/translations')
export class AdminTranslationsController {
  constructor(private readonly translations: Translations) {}
  @Post('run')
  @HttpCode(200)
  @ApiDataResponse(TranslationTaskDto)
  run(@Body() input: TranslationInputDto, @Req() req: HttpRequest) {
    return this.translations.run(input, auditActor(req));
  }
  @Get('tasks/:id')
  @ApiDataResponse(TranslationTaskDto)
  task(@Param('id') id: string) {
    return this.translations.task(id);
  }
  @Post('review')
  @HttpCode(204)
  @ApiEmptyResponse()
  review(@Body() input: TranslationReviewDto, @Req() req: HttpRequest) {
    return this.translations.review(input, auditActor(req));
  }
  @Get('overview')
  @ApiDataResponse(TranslationOverviewDto, { page: true })
  overview(@Query() q: TranslationOverviewQueryDto) {
    return this.translations.overview(q);
  }
}
