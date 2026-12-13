import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { WebsiteContent } from '../../domain/site/website';
import { WebsiteLiveDto } from '../../domain/site/website.dto';
@ApiTags('Website content')
@Public()
@Controller('api/v1/website-content')
export class WebsiteController {
  constructor(private readonly website: WebsiteContent) {}
  @Get(':locale')
  @ApiDataResponse(WebsiteLiveDto, { array: true })
  publicEntries(@Param('locale') locale: string) {
    return this.website.live(locale);
  }
}
