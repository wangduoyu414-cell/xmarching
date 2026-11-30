import { EventOperations } from '../../domain/ecosystem/event-operations';
import { EventBroadcastDto } from '../../domain/ecosystem/event-operations.dto';
import { ContentPacks } from '../../domain/ecosystem/content-packs';
import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  Patch,
  HttpCode,
  Req,
  Param,
  Header,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { Inquiries } from '../../domain/ecosystem/inquiries';
import { Settings } from '../../domain/site/settings';
import { FileUrlDto } from '../../domain/files/dto';
import {
  ResultsInquiryInputDto,
  ContentPackPublicDto,
  ParticipationCardDto,
  ParticipationQueryDto,
  ParticipationPrivacyDto,
  ResultsInquiryDto,
  InquirySummaryDto,
  SeasonInquirySummaryDto,
  InquiryQueryDto,
  ResultsDiscussionDto,
  ResultsDiscussionQueryDto,
} from '../../domain/ecosystem/season.dto';
@ApiTags('Plan - season - public')
@Controller('/api/v1')
export class PlanSeasonPublicController {
  constructor(
    private readonly inquiries: Inquiries,
    private readonly packs: ContentPacks,
    private readonly eventOps: EventOperations,
    private readonly idem: Idempotency,
    private readonly settings: Settings,
  ) {}
  @Get('seasons/:year/inquiry-summary')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_seasonInquirySummary' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SeasonInquirySummaryDto)
  async seasonInquirySummary(
    @Req() req: HttpRequest,
    @Param('year', ParseIntPipe) year: number,
    @Query() _q: ResultsDiscussionQueryDto,
  ) {
    return this.inquiries.seasonSummary(year, await this.settings.language(req));
  }
  @Get('me/inquiries')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_getMeInquiries' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResultsInquiryDto, { page: true })
  getMeInquiries(@Req() req: HttpRequest, @Query() q: InquiryQueryDto) {
    return this.inquiries.list(req.principal!, q);
  }
  @Get('inquiries/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_getInquiry' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResultsInquiryDto)
  getInquiry(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.inquiries.get(req.principal!, id);
  }
  @Get('inquiries/:id/files/:fileId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_file' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(FileUrlDto)
  file(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.inquiries.file(req.principal!, id, fileId);
  }
  @Post('events/:id/inquiries')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_postEventsIdInquiries' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResultsInquiryDto)
  async postEventsIdInquiries(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ResultsInquiryInputDto,
  ) {
    const row = await planWrite(this.idem, req, () =>
      this.inquiries.create(req.principal!, id, input, auditActor(req)),
    );
    return this.inquiries.get(req.principal!, row.id);
  }
  @Get('events/:id/inquiry-summary')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_getEventsIdInquirySummary' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(InquirySummaryDto)
  getEventsIdInquirySummary(@Param('id') id: string) {
    return this.inquiries.summary(id);
  }
  @Get('events/:id/results-discussion')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_discussion' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ResultsDiscussionDto)
  async discussion(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() _q: ResultsDiscussionQueryDto,
  ) {
    return this.inquiries.discussion(id, await this.settings.language(req));
  }
  @Get('events/:id/content-pack')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_contentPack' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ContentPackPublicDto)
  async contentPack(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() _q: ResultsDiscussionQueryDto,
  ) {
    return this.packs.public(id, await this.settings.language(req));
  }
  @Get('me/participation-cards')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_cards' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ParticipationCardDto, { page: true })
  async cards(@Req() req: HttpRequest, @Query() q: ParticipationQueryDto) {
    return this.packs.cards(req.principal!, q, await this.settings.language(req));
  }
  @Get('participation-cards/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_card' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ParticipationCardDto)
  async card(@Req() req: HttpRequest, @Param('id') id: string, @Query() q: ParticipationQueryDto) {
    return this.packs.cards(req.principal!, q, await this.settings.language(req), id);
  }
  @Patch('participation-cards/:id')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonPublicController_cardPrivacy' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ParticipationCardDto)
  async cardPrivacy(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ParticipationPrivacyDto,
  ) {
    await planWrite(this.idem, req, () =>
      this.packs.privacy(req.principal!, id, input, auditActor(req)),
    );
    return this.packs.cards(
      req.principal!,
      new ParticipationQueryDto(),
      await this.settings.language(req),
      id,
    );
  }
  @Get('events/:id/broadcast')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonPublicController_eventBroadcast' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(EventBroadcastDto)
  async eventBroadcast(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() _q: ResultsDiscussionQueryDto,
  ) {
    return this.eventOps.broadcast(id, await this.settings.language(req));
  }
}
