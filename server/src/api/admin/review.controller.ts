import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ContentCatalog } from '../../domain/content/catalog';
import { ContentSortDto } from '../../domain/content/shared.dto';
import { Videos } from '../../domain/review/videos';
import {
  AdminTeamDto,
  AdminWorkDto,
  TeamInputDto,
  TeamPatchDto,
  TeamQueryDto,
  WorkInputDto,
  WorkPatchDto,
  WorksQueryDto,
  VideoUploadDto,
  VideoUploadAuthDto,
} from '../../domain/review/review.dto';

@ApiTags('Team administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/teams')
export class AdminTeamController {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly videos: Videos,
  ) {}
  @Get()
  @RequirePermissions('team:read')
  @ApiDataResponse(AdminTeamDto, { page: true })
  list(@Query() q: TeamQueryDto) {
    return this.catalog.list('TEAM', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('team:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('TEAM', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('team:read')
  @ApiDataResponse(AdminTeamDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('TEAM', id);
  }
  @Post()
  @RequirePermissions('team:write')
  @ApiDataResponse(AdminTeamDto, { status: 201 })
  create(@Body() input: TeamInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('TEAM', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('team:write')
  @ApiDataResponse(AdminTeamDto)
  update(@Param('id') id: string, @Body() input: TeamPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('TEAM', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('team:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('TEAM', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('team:write')
  @ApiDataResponse(AdminTeamDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('TEAM', id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('team:write')
  @ApiDataResponse(AdminTeamDto)
  publish(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('TEAM', id, 'publish', req.principal!, auditActor(req));
  }
  @Post(':id/offline')
  @HttpCode(200)
  @RequirePermissions('team:write')
  @ApiDataResponse(AdminTeamDto)
  offline(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('TEAM', id, 'offline', req.principal!, auditActor(req));
  }
}

@ApiTags('Work administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/works')
export class AdminWorkController {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly videos: Videos,
  ) {}
  @Get()
  @RequirePermissions('work:read')
  @ApiDataResponse(AdminWorkDto, { page: true })
  list(@Query() q: WorksQueryDto) {
    return this.catalog.list('WORK', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('work:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('WORK', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('work:read')
  @ApiDataResponse(AdminWorkDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('WORK', id);
  }
  @Post()
  @RequirePermissions('work:write')
  @ApiDataResponse(AdminWorkDto, { status: 201 })
  create(@Body() input: WorkInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('WORK', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('work:write')
  @ApiDataResponse(AdminWorkDto)
  update(@Param('id') id: string, @Body() input: WorkPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('WORK', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('work:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('WORK', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('work:write')
  @ApiDataResponse(AdminWorkDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('WORK', id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('work:write')
  @ApiDataResponse(AdminWorkDto)
  publish(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('WORK', id, 'publish', req.principal!, auditActor(req));
  }
  @Post(':id/offline')
  @HttpCode(200)
  @RequirePermissions('work:write')
  @ApiDataResponse(AdminWorkDto)
  offline(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('WORK', id, 'offline', req.principal!, auditActor(req));
  }
  @Post(':id/video/upload-auth')
  @HttpCode(200)
  @RequirePermissions('work:write')
  @ApiDataResponse(VideoUploadAuthDto)
  upload(@Param('id') id: string, @Body() input: VideoUploadDto, @Req() req: HttpRequest) {
    return this.videos.upload(id, input, auditActor(req));
  }
  @Post(':id/video/renew-upload-auth')
  @HttpCode(200)
  @RequirePermissions('work:write')
  @ApiDataResponse(VideoUploadAuthDto)
  renewUpload(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.videos.renewUpload(id, auditActor(req));
  }
  @Post(':id/video/refresh')
  @HttpCode(200)
  @RequirePermissions('work:write')
  @ApiDataResponse(AdminWorkDto)
  async refresh(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.videos.refresh(id, auditActor(req));
  }
}
