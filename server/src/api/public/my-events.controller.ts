import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { MyEvents } from '../../domain/ecosystem/my-events';
import { MyEventDto, MyEventsQueryDto } from '../../domain/ecosystem/my-events.dto';
import { Settings } from '../../domain/site/settings';
@ApiTags('My events')
@Controller('/api/v1/me/events')
export class MyEventsController {
  constructor(
    private readonly events: MyEvents,
    private readonly settings: Settings,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'MyEventsController_list', summary: 'GET /me/events' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MyEventDto, { page: true })
  async list(@Req() req: HttpRequest, @Query() q: MyEventsQueryDto) {
    return this.events.list(req.principal!, { ...q, lang: await this.settings.language(req) });
  }
}
