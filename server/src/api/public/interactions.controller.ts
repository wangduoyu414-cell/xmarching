import { Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, RequireConsents } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { Interactions } from '../../domain/review/interactions';
import {
  FavoritesQueryDto,
  WorkLikeDto,
  WorkFavoriteDto,
} from '../../domain/review/interactions.dto';
import { WorkCardDto } from '../../domain/review/review.dto';
@ApiTags('Work interactions')
@Controller('api/v1')
export class InteractionsController {
  constructor(
    private readonly interactions: Interactions,
    private readonly settings: Settings,
  ) {}
  @Put('works/:id/like')
  @RequireConsents()
  @ApiDataResponse(WorkLikeDto)
  like(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.interactions.set(id, 'like', true, req);
  }
  @Delete('works/:id/like')
  @ApiDataResponse(WorkLikeDto)
  unlike(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.interactions.set(id, 'like', false, req);
  }
  @Put('favorites/WORK/:id')
  @RequireConsents()
  @ApiDataResponse(WorkFavoriteDto)
  favorite(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.interactions.set(id, 'favorite', true, req);
  }
  @Delete('favorites/WORK/:id')
  @ApiDataResponse(WorkFavoriteDto)
  unfavorite(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.interactions.set(id, 'favorite', false, req);
  }
  @Get('me/favorites')
  @ApiDataResponse(WorkCardDto, { page: true })
  async favorites(@Query() q: FavoritesQueryDto, @Req() req: HttpRequest) {
    return this.interactions.favorites(q, req.principal!.id, await this.settings.language(req));
  }
  @Post('works/:id/views')
  @HttpCode(204)
  @Public()
  @ApiEmptyResponse()
  view(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.interactions.view(
      id,
      req.principal ? 'user:' + req.principal.id : 'ip:' + (req.ip ?? ''),
    );
  }
}
