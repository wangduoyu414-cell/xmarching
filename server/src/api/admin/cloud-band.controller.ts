import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { ApiCloudMedia, sendCloudMedia } from '../../common/cloud-media';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { CloudBand } from '../../domain/courses/cloud-band';
import {
  CloudMixCreateDto,
  CloudMixDto,
  CloudQueryDto,
  CloudTrackDto,
  CloudTrackPatchDto,
} from '../../domain/courses/cloud-band.dto';
import { AdminAudience, RequirePermissions } from '../../common/security';
@ApiTags('Cloud band')
@AdminAudience()
@Controller('/api/admin/v1')
export class CloudBandAdminController {
  constructor(
    private readonly service: CloudBand,
    private readonly idem: Idempotency,
  ) {}
  @Get('cloud-band-tracks')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'CloudBandAdminController_tracks' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CloudTrackDto, { page: true })
  tracks(@Req() req: HttpRequest, @Query() q: CloudQueryDto) {
    return this.service.list(req.principal!, q, 'tracks');
  }
  @Get('cloud-band-tracks/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'CloudBandAdminController_track' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CloudTrackDto)
  track(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.service.track(req.principal!, id);
  }
  @Get('cloud-band-tracks/:id/media')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'CloudBandAdminController_trackMedia' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiCloudMedia()
  async trackMedia(@Req() req: HttpRequest, @Param('id') id: string, @Res() res: Response) {
    sendCloudMedia(res, await this.service.bytes(req.principal!, 'track', id, req.headers.range));
  }
  @Get('cloud-band-mixes')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'CloudBandAdminController_mixes' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CloudMixDto, { page: true })
  mixes(@Req() req: HttpRequest, @Query() q: CloudQueryDto) {
    return this.service.list(req.principal!, q, 'mixes');
  }
  @Get('cloud-band-mixes/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'CloudBandAdminController_mix' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CloudMixDto)
  mix(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.service.mix(req.principal!, id);
  }
  @Get('cloud-band-mixes/:id/media')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiOperation({ operationId: 'CloudBandAdminController_mixMedia' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiCloudMedia()
  async mixMedia(@Req() req: HttpRequest, @Param('id') id: string, @Res() res: Response) {
    sendCloudMedia(res, await this.service.bytes(req.principal!, 'mix', id, req.headers.range));
  }
  @Patch('cloud-band-tracks/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'CloudBandAdminController_update' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CloudTrackDto)
  async update(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CloudTrackPatchDto,
  ) {
    await this.service.authorizeTrack(req.principal!, id);
    return planWrite(this.idem, req, () =>
      this.service.update(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('cloud-band-mixes')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'CloudBandAdminController_createMix' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CloudMixDto)
  async createMix(@Req() req: HttpRequest, @Body() input: CloudMixCreateDto) {
    await this.service.authorize(req.principal!, input.challengeId, true);
    return planWrite(this.idem, req, () =>
      this.service.createMix(req.principal!, input.challengeId, input, auditActor(req)),
    );
  }
}
