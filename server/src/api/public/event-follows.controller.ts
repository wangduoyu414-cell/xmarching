import { Controller, Delete, Get, Param, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { EventFollows } from '../../domain/events/event-follows';
import { EventFollowDto } from '../../domain/events/event-follows.dto';
import { EventCardDto } from '../../domain/events/event-public.dto';
import { PublicContentQueryDto } from '../../domain/content/shared.dto';
@ApiTags('Seasons and events')
@Controller('api/v1')
export class EventFollowsController {
  constructor(
    private readonly follows: EventFollows,
    private readonly settings: Settings,
  ) {}
  @Get('events/:id/follow')
  @Public()
  @ApiDataResponse(EventFollowDto)
  status(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.follows.status(id, req.principal?.typ === 'user' ? req.principal.id : undefined);
  }
  @Put('events/:id/follow')
  @RequireConsents()
  @ApiDataResponse(EventFollowDto)
  follow(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.follows.set(id, true, req);
  }
  @Delete('events/:id/follow')
  @ApiDataResponse(EventFollowDto)
  unfollow(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.follows.set(id, false, req);
  }
  @Get('me/followed-events')
  @ApiDataResponse(EventCardDto, { page: true })
  async mine(@Query() q: PublicContentQueryDto, @Req() req: HttpRequest) {
    return this.follows.mine(q, req.principal!.id, await this.settings.language(req));
  }
}
