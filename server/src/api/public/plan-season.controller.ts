import { Controller, Body, Query, Get, Post, HttpCode, Req, Param, Header } from '@nestjs/common';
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
  ResultsInquiryDto,
  InquirySummaryDto,
  InquiryQueryDto,
  ResultsDiscussionDto,
  ResultsDiscussionQueryDto,
} from '../../domain/ecosystem/season.dto';
@ApiTags('Plan - season - public')
@Controller('/api/v1')
export class PlanSeasonPublicController {
  constructor(
    private readonly inquiries: Inquiries,
    private readonly idem: Idempotency,
    private readonly settings: Settings,
  ) {}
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
}
