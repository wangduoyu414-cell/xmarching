import { Sponsored } from '../../common/sponsored';
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { TaggedCache } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { Courses } from '../../domain/courses/courses';
import {
  CourseCardDto,
  CourseCatalogDto,
  CourseDetailDto,
  CourseQueryDto,
  LessonPlayDto,
  LessonProgressDto,
  LessonProgressInputDto,
  MyCourseDto,
} from '../../domain/courses/course.dto';
import { SiteQuery } from './site.controller';
@ApiTags('Online learning')
@Controller('api/v1')
export class CoursesController {
  constructor(
    private readonly courses: Courses,
    private readonly settings: Settings,
    private readonly cache: TaggedCache,
  ) {}
  @Sponsored('COURSE')
  @Get('courses/catalog')
  @Public()
  @ApiDataResponse(CourseCatalogDto)
  async catalog(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req);
    return this.cache.remember(
      '/courses/catalog',
      q,
      lang,
      ['courses', 'experts', 'site'],
      300,
      () => this.courses.catalog(lang),
    );
  }
  @Sponsored('COURSE')
  @Get('courses')
  @Public()
  @ApiDataResponse(CourseCardDto, { page: true })
  async list(@Query() q: CourseQueryDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req);
    return this.cache.remember('/courses', q, lang, ['courses', 'experts'], 300, () =>
      this.courses.list(q, lang),
    );
  }
  @Sponsored('COURSE')
  @Get('courses/:slug')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiDataResponse(CourseDetailDto)
  async detail(@Param('slug') slug: string, @Req() req: HttpRequest) {
    return this.courses.detail(
      slug,
      await this.settings.language(req),
      req.principal?.typ === 'user' ? req.principal.id : undefined,
    );
  }
  @Post('lessons/:id/play')
  @Public()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @RequireConsents()
  @ApiDataResponse(LessonPlayDto)
  play(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.courses.play(id, req);
  }
  @Post('lessons/:id/progress')
  @HttpCode(200)
  @ApiDataResponse(LessonProgressDto)
  progress(
    @Param('id') id: string,
    @Body() input: LessonProgressInputDto,
    @Req() req: HttpRequest,
  ) {
    return this.courses.progress(id, input, req);
  }
  @Get('me/learning')
  @ApiDataResponse(MyCourseDto, { array: true })
  async mine(@Req() req: HttpRequest) {
    return this.courses.mine(req.principal!.id, await this.settings.language(req));
  }
}
