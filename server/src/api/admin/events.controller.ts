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
import {
  RegistrationChecklistTasks,
  EventChecklistPolicyDto,
} from '../../domain/registrations/checklist-tasks';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions, RequireAnyPermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ContentSortDto } from '../../domain/content/shared.dto';
import { Seasons } from '../../domain/events/seasons';
import { Events } from '../../domain/events/events';
import { EventChildren } from '../../domain/events/event-children';
import { EventScheduleChanges } from '../../domain/events/schedule-changes';
import { AdminScheduleChangeDto } from '../../domain/events/schedule-changes.dto';
import { PaginationDto } from '../../common/pagination';
import { Settings } from '../../domain/site/settings';
import {
  SeasonInputDto,
  SeasonPatchDto,
  SeasonQueryDto,
  AdminSeasonDto,
  SeasonDocumentInputDto,
  SeasonDocumentPatchDto,
  AdminSeasonDocumentDto,
} from '../../domain/events/season.dto';
import { SeasonDocuments } from '../../domain/events/season-documents';
import { EventFollows } from '../../domain/events/event-follows';
import { EventNotifyInputDto, EventNotifyResultDto } from '../../domain/events/event-follows.dto';
import {
  EventInputDto,
  EventPatchDto,
  EventPublishDto,
  EventDraftSaveDto,
  EventDraftVersionDto,
  EventDraftViewDto,
  AdminEventQueryDto,
  AdminEventDto,
} from '../../domain/events/event.dto';
import {
  ScheduleInputDto,
  SchedulePatchDto,
  AdminScheduleDto,
  EventMediaInputDto,
  EventMediaPatchDto,
  AdminEventMediaDto,
} from '../../domain/events/event-children.dto';

@ApiTags('Season administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/seasons')
export class AdminSeasonsController {
  constructor(private readonly seasons: Seasons) {}
  @Get()
  @RequirePermissions('season:read')
  @ApiDataResponse(AdminSeasonDto, { page: true })
  list(@Query() q: SeasonQueryDto) {
    return this.seasons.list(q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('season:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.seasons.sort(input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('season:read')
  @ApiDataResponse(AdminSeasonDto)
  detail(@Param('id') id: string) {
    return this.seasons.detail(id);
  }
  @Post()
  @RequirePermissions('season:write')
  @ApiDataResponse(AdminSeasonDto, { status: 201 })
  create(@Body() input: SeasonInputDto, @Req() req: HttpRequest) {
    return this.seasons.save(input, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('season:write')
  @ApiDataResponse(AdminSeasonDto)
  update(@Param('id') id: string, @Body() input: SeasonPatchDto, @Req() req: HttpRequest) {
    return this.seasons.save(input, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('season:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.seasons.action(id, 'delete', auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('season:write')
  @ApiDataResponse(AdminSeasonDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.seasons.action(id, 'restore', auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('season:write')
  @ApiDataResponse(AdminSeasonDto)
  publish(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.seasons.action(id, 'publish', auditActor(req));
  }
  @Put(':id/current')
  @HttpCode(200)
  @RequirePermissions('season:write')
  @ApiDataResponse(AdminSeasonDto)
  current(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.seasons.action(id, 'current', auditActor(req));
  }
}

@ApiTags('Event administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/events')
export class AdminEventsController {
  constructor(
    private readonly events: Events,
    private readonly checklists: RegistrationChecklistTasks,
    private readonly follows: EventFollows,
  ) {}
  @Get(':id/checklist-policy')
  @RequirePermissions('event:read')
  @ApiDataResponse(EventChecklistPolicyDto)
  checklistPolicy(@Param('id') id: string) {
    return this.checklists.policy(id);
  }
  @Patch(':id/checklist-policy')
  @RequirePermissions('event:write')
  @ApiDataResponse(EventChecklistPolicyDto)
  saveChecklistPolicy(
    @Param('id') id: string,
    @Body() input: EventChecklistPolicyDto,
    @Req() req: HttpRequest,
  ) {
    return this.checklists.policy(id, input, auditActor(req));
  }
  @Get()
  @RequirePermissions('event:read')
  @ApiDataResponse(AdminEventDto, { page: true })
  list(@Query() q: AdminEventQueryDto) {
    return this.events.list(q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.events.sort(input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('event:read')
  @ApiDataResponse(AdminEventDto)
  detail(@Param('id') id: string) {
    return this.events.detail(id);
  }
  @Post()
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminEventDto, { status: 201 })
  create(@Body() input: EventInputDto, @Req() req: HttpRequest) {
    return this.events.save(input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequireAnyPermissions('event:write', 'event:content')
  @ApiDataResponse(AdminEventDto)
  update(@Param('id') id: string, @Body() input: EventPatchDto, @Req() req: HttpRequest) {
    return this.events.save(input, req.principal!, auditActor(req), id);
  }
  @Get(':id/editorial-draft')
  @RequirePermissions('event:read')
  @ApiDataResponse(EventDraftViewDto)
  draft(@Param('id') id: string) {
    return this.events.draft(id);
  }
  @Put(':id/editorial-draft')
  @RequireAnyPermissions('event:content', 'event:write')
  @ApiDataResponse(EventDraftViewDto)
  saveDraft(@Param('id') id: string, @Body() input: EventDraftSaveDto, @Req() req: HttpRequest) {
    return this.events.saveDraft(id, input, req.principal!, auditActor(req));
  }
  @Post(':id/editorial-draft/discard')
  @HttpCode(200)
  @RequirePermissions('event:publish')
  @ApiDataResponse(EventDraftViewDto)
  discardDraft(
    @Param('id') id: string,
    @Body() input: EventDraftVersionDto,
    @Req() req: HttpRequest,
  ) {
    return this.events.discardDraft(id, input, req.principal!, auditActor(req));
  }
  @Post(':id/editorial-draft/apply')
  @HttpCode(200)
  @RequirePermissions('event:publish')
  @ApiDataResponse(AdminEventDto)
  applyDraft(
    @Param('id') id: string,
    @Body() input: EventDraftVersionDto,
    @Req() req: HttpRequest,
  ) {
    return this.events.applyDraft(id, input, req.principal!, auditActor(req));
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.events.action(id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminEventDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.events.action(id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('event:publish')
  @ApiDataResponse(AdminEventDto)
  publish(@Param('id') id: string, @Body() input: EventPublishDto, @Req() req: HttpRequest) {
    return this.events.action(
      id,
      'publish',
      req.principal!,
      auditActor(req),
      input.expectedVersion,
    );
  }
  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions('event:publish')
  @ApiDataResponse(AdminEventDto)
  archive(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.events.action(id, 'archive', req.principal!, auditActor(req));
  }
  @Post(':id/notify-followers')
  @HttpCode(200)
  @RequirePermissions('event:publish')
  @ApiDataResponse(EventNotifyResultDto)
  notifyFollowers(
    @Param('id') id: string,
    @Body() input: EventNotifyInputDto,
    @Req() req: HttpRequest,
  ) {
    return this.follows.notify(id, input.message, auditActor(req));
  }
}
@ApiTags('Event schedule and media')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/events/:eventId')
export class AdminEventChildrenController {
  constructor(
    private readonly children: EventChildren,
    private readonly changes: EventScheduleChanges,
    private readonly settings: Settings,
  ) {}

  @Get('schedule-changes')
  @RequirePermissions('event:read', 'registration:read')
  @ApiDataResponse(AdminScheduleChangeDto, { page: true })
  async scheduleChanges(
    @Param('eventId') eventId: string,
    @Query() query: PaginationDto,
    @Req() req: HttpRequest,
  ) {
    return this.changes.list(eventId, query, await this.settings.language(req));
  }

  @Post('schedule-changes/:id/notify')
  @HttpCode(200)
  @RequirePermissions('event:read', 'registration:read', 'event:publish')
  @ApiDataResponse(EventNotifyResultDto)
  notifySchedule(
    @Param('eventId') eventId: string,
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    return this.changes.notify(eventId, id, auditActor(req));
  }

  @Get('schedule-items')
  @RequirePermissions('event:read')
  @ApiDataResponse(AdminScheduleDto, { array: true })
  scheduleList(@Param('eventId') eventId: string) {
    return this.children.list(eventId, 'schedule');
  }
  @Post('schedule-items')
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminScheduleDto, { status: 201 })
  scheduleCreate(
    @Param('eventId') eventId: string,
    @Body() input: ScheduleInputDto,
    @Req() req: HttpRequest,
  ) {
    return this.children.schedule(eventId, input, auditActor(req));
  }
  @Patch('schedule-items/:id')
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminScheduleDto)
  scheduleUpdate(
    @Param('eventId') eventId: string,
    @Param('id') id: string,
    @Body() input: SchedulePatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.children.schedule(eventId, input, auditActor(req), id);
  }
  @Delete('schedule-items/:id')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  scheduleRemove(
    @Param('eventId') eventId: string,
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    return this.children.remove(eventId, id, 'schedule', auditActor(req));
  }
  @Put('schedule-items/sort')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  scheduleSort(
    @Param('eventId') eventId: string,
    @Body() input: ContentSortDto,
    @Req() req: HttpRequest,
  ) {
    return this.children.sort(eventId, input.items, 'schedule', auditActor(req));
  }

  @Get('media')
  @RequirePermissions('event:read')
  @ApiDataResponse(AdminEventMediaDto, { array: true })
  mediaList(@Param('eventId') eventId: string) {
    return this.children.list(eventId, 'media');
  }
  @Post('media')
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminEventMediaDto, { status: 201 })
  mediaCreate(
    @Param('eventId') eventId: string,
    @Body() input: EventMediaInputDto,
    @Req() req: HttpRequest,
  ) {
    return this.children.media(eventId, input, req.principal!, auditActor(req));
  }
  @Patch('media/:id')
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminEventMediaDto)
  mediaUpdate(
    @Param('eventId') eventId: string,
    @Param('id') id: string,
    @Body() input: EventMediaPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.children.media(eventId, input, req.principal!, auditActor(req), id);
  }
  @Delete('media/:id')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  mediaRemove(@Param('eventId') eventId: string, @Param('id') id: string, @Req() req: HttpRequest) {
    return this.children.remove(eventId, id, 'media', auditActor(req));
  }
  @Put('media/sort')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  mediaSort(
    @Param('eventId') eventId: string,
    @Body() input: ContentSortDto,
    @Req() req: HttpRequest,
  ) {
    return this.children.sort(eventId, input.items, 'media', auditActor(req));
  }
}
@ApiTags('Season administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/seasons/:seasonId/documents')
export class AdminSeasonDocumentsController {
  constructor(private readonly documents: SeasonDocuments) {}
  @Get()
  @RequirePermissions('event:read')
  @ApiDataResponse(AdminSeasonDocumentDto, { array: true })
  list(@Param('seasonId') seasonId: string) {
    return this.documents.list(seasonId);
  }
  @Post()
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminSeasonDocumentDto, { status: 201 })
  create(
    @Param('seasonId') seasonId: string,
    @Body() input: SeasonDocumentInputDto,
    @Req() req: HttpRequest,
  ) {
    return this.documents.save(seasonId, input, req.principal!, auditActor(req));
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  sort(
    @Param('seasonId') seasonId: string,
    @Body() input: ContentSortDto,
    @Req() req: HttpRequest,
  ) {
    return this.documents.sort(seasonId, input.items, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('event:write')
  @ApiDataResponse(AdminSeasonDocumentDto)
  update(
    @Param('seasonId') seasonId: string,
    @Param('id') id: string,
    @Body() input: SeasonDocumentPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.documents.save(seasonId, input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('event:write')
  @ApiEmptyResponse()
  remove(@Param('seasonId') seasonId: string, @Param('id') id: string, @Req() req: HttpRequest) {
    return this.documents.remove(seasonId, id, auditActor(req));
  }
}
