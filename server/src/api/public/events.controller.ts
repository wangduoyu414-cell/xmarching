import { Sponsored } from '../../common/sponsored';
import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { TaggedCache } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { PublicEvents } from '../../domain/events/events-public';
import { EventQueryDto } from '../../domain/events/event.dto';
import { EventCardDto, EventDetailDto, SeasonViewDto } from '../../domain/events/event-public.dto';
import { SiteQuery } from './site.controller';
@ApiTags('Seasons and events')
@Public()
@Controller('api/v1')
export class EventsController {
  constructor(
    private readonly events: PublicEvents,
    private readonly settings: Settings,
    private readonly cache: TaggedCache,
  ) {}
  private async cached<T>(
    path: string,
    q: object,
    req: HttpRequest,
    load: (lang: string) => Promise<T>,
  ) {
    const lang = await this.settings.language(req);
    if (req.principal) return load(lang);
    const clock = await this.events.clockKey();
    return this.cache.remember(
      path,
      { ...q, clock },
      lang,
      [
        'events',
        'seasons',
        'site',
        'articles',
        'customer-services',
        'membership-levels',
        'fx',
        'teams',
      ],
      60,
      () => load(lang),
    );
  }
  @Get('seasons/current')
  @ApiDataResponse(SeasonViewDto)
  current(@Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/seasons/current', q, req, (lang) => this.events.season('current', lang));
  }
  @Get('seasons/:year')
  @ApiDataResponse(SeasonViewDto)
  season(
    @Param('year', ParseIntPipe) year: number,
    @Query() q: SiteQuery,
    @Req() req: HttpRequest,
  ) {
    return this.cached('/seasons/' + year, q, req, (lang) => this.events.season(year, lang));
  }
  @Sponsored('EVENT')
  @Get('events')
  @ApiDataResponse(EventCardDto, { page: true })
  list(@Query() q: EventQueryDto, @Req() req: HttpRequest) {
    return this.cached('/events', q, req, (lang) => this.events.list(q, lang));
  }
  @Sponsored('EVENT')
  @Get('events/:slug')
  @ApiDataResponse(EventDetailDto)
  detail(@Param('slug') slug: string, @Query() q: SiteQuery, @Req() req: HttpRequest) {
    return this.cached('/events/' + slug, q, req, (lang) => this.events.detail(slug, lang));
  }
}
